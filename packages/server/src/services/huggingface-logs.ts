import { db } from "../db";
import { applications } from "../db/schema";
import { eq } from "drizzle-orm";
import { logger } from "../lib/logger";

const activeLogStreams = new Map<string, AbortController>();

export const stopHFLogStream = (applicationId: string) => {
	const controller = activeLogStreams.get(applicationId);
	if (controller) {
		controller.abort();
		activeLogStreams.delete(applicationId);
		logger.info(`Stopped HF log stream for ${applicationId}`);
	}
};

export const startHFLogStream = async (applicationId: string) => {
	const application = await db.query.applications.findFirst({
		where: eq(applications.applicationId, applicationId),
	});

	if (
		!application ||
		!application.hfDeploymentEnabled ||
		!application.hfToken
	) {
		return;
	}

	// Stop existing stream if any
	stopHFLogStream(applicationId);

	const spaceId = `${application.hfSpaceOwner}/${application.hfSpaceName}`;
	const token = application.hfToken;

	logger.info(`Starting HF log stream for ${spaceId}`);

	const controller = new AbortController();
	activeLogStreams.set(applicationId, controller);

	try {
		// First, check build logs
		await streamLogs(applicationId, spaceId, token, "build", controller.signal);
		// Then, check run logs
		await streamLogs(applicationId, spaceId, token, "run", controller.signal);
	} catch (error) {
		if (!(error instanceof Error && error.name === "AbortError")) {
			logger.error(
				`Failed to start HF Log Stream for ${spaceId}: ${error instanceof Error ? error.message : String(error)}`,
			);
		}
	}
};

const streamLogs = async (
	applicationId: string,
	spaceId: string,
	token: string,
	type: "build" | "run",
	signal: AbortSignal,
) => {
	const url = `https://huggingface.co/api/spaces/${spaceId}/logs/${type}`;

	try {
		const response = await fetch(url, {
			headers: {
				Authorization: `Bearer ${token}`,
				Accept: "text/event-stream",
			},
			signal,
		});

		if (!response.body) {
			throw new Error(`No response body for ${type} logs`);
		}

		const reader = response.body.getReader();
		const decoder = new TextDecoder();
		let buffer = "";

		while (true) {
			const { done, value } = await reader.read();
			if (done) break;

			buffer += decoder.decode(value, { stream: true });
			const lines = buffer.split("\n");
			buffer = lines.pop() || "";

			for (const line of lines) {
				if (line.startsWith("data: ")) {
					const logContent = line.slice(6);
					await handleHFLog(applicationId, logContent);

					// If we are in build logs and see success, we might want to break and move to run logs
					if (type === "build" && logContent.includes("Pushing image")) {
						reader.cancel();
						return;
					}
				}
			}
		}
	} catch (error) {
		if (!(error instanceof Error && error.name === "AbortError")) {
			throw error;
		}
	}
};

const handleHFLog = async (applicationId: string, logContent: string) => {
	// Simple error detection
	const errorPatterns = [/ERROR/i, /FATAL/i, /RuntimeError/i, /Exception/i];
	const hasError = errorPatterns.some((pattern) => pattern.test(logContent));

	if (hasError) {
		logger.warn(
			`Error detected in HF logs for app ${applicationId}: ${logContent}`,
		);
		// Trigger self-healing if enabled
		await triggerSelfHealing(applicationId, logContent);
	}
};

const selfHealingRetries = new Map<string, number>();

const triggerSelfHealing = async (applicationId: string, errorLog: string) => {
	const application = await db.query.applications.findFirst({
		where: eq(applications.applicationId, applicationId),
	});

	if (
		!application ||
		!application.selfHealingEnabled ||
		!application.julesApiKey
	) {
		return;
	}

	const retries = selfHealingRetries.get(applicationId) || 0;
	if (retries >= (application.maxSelfHealingRetries || 3)) {
		logger.info(`Max self-healing retries reached for app ${applicationId}`);
		return;
	}

	selfHealingRetries.set(applicationId, retries + 1);

	logger.info(
		`Triggering self-healing for app ${applicationId} (Attempt ${retries + 1})`,
	);

	try {
		const repo = application.repository; // e.g. "user/repo"
		const owner = application.owner;
		const branch = application.branch || "main";

		const response = await fetch("https://jules.googleapis.com/v1alpha/sessions", {
			method: "POST",
			headers: {
				"X-Goog-Api-Key": application.julesApiKey,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				source: {
					repo: `gh/${owner}/${repo}`,
					branch: branch,
				},
				instructions: `Fix error from logs: ${errorLog}. Commit the fix directly to the branch.`,
			}),
		});

		if (!response.ok) {
			const errorData = await response.text();
			throw new Error(`Jules API error: ${errorData}`);
		}

		logger.info(`Self-healing session created for app ${applicationId}`);
	} catch (error) {
		logger.error(
			`Self-healing failed for app ${applicationId}: ${error instanceof Error ? error.message : String(error)}`,
		);
	}
};
