import { execAsync } from "../process/execAsync";
import { getBuildAppDirectory } from "../filesystem/directory";
import type { ApplicationNested } from "./index";
import path from "node:path";
import fs from "node:fs";

export const generateHuggingFaceArtifacts = async (application: ApplicationNested) => {
	const buildAppDirectory = getBuildAppDirectory(application);

	// 1. Generate Dockerfile using nixpacks
	// We set PORT=7860 as it is the default for HF Spaces
	const { stdout: nixpacksDockerfile } = await execAsync(`PORT=7860 nixpacks build ${buildAppDirectory} --print-dockerfile`);

	// Modify Dockerfile to be HF compliant (User 1000)
	// Hugging Face requires UID 1000.

	let hfDockerfile = nixpacksDockerfile;

	// Add user 1000 logic if not present
	if (!hfDockerfile.includes("1000")) {
		hfDockerfile += `
# HF Compliance
USER root
RUN useradd -m -u 1000 user || echo "User already exists"
RUN chown -R 1000:1000 /app || true
USER 1000
ENV HOME=/home/user PATH=/home/user/.local/bin:$PATH
`;
	}

	fs.writeFileSync(path.join(buildAppDirectory, "Dockerfile.hf"), hfDockerfile);

	// 2. Generate README.md with YAML frontmatter
	const title = application.name;
	const hfREADME = `---
title: ${title}
emoji: 🚀
colorFrom: blue
colorTo: green
sdk: docker
app_port: 7860
---

Deployed via Dokploy.
`;
	fs.writeFileSync(path.join(buildAppDirectory, "README.md.hf"), hfREADME);
};

export const pushToHuggingFace = async (application: ApplicationNested, logPath: string) => {
	const { hfToken, hfSpaceName, hfSpaceOwner } = application;
	if (!hfToken || !hfSpaceName || !hfSpaceOwner) {
		throw new Error("Hugging Face configuration missing (Token, Space Name, or Owner)");
	}

	const buildAppDirectory = getBuildAppDirectory(application);
	const remoteUrl = `https://user:${hfToken}@huggingface.co/spaces/${hfSpaceOwner}/${hfSpaceName}`;

	const setupCommands = [
		`cp Dockerfile.hf Dockerfile`,
		`cp README.md.hf README.md`,
		`git init -b main`,
		`git config user.email "dokploy@dokploy.com"`,
		`git config user.name "Dokploy"`,
		`git add .`,
		`git commit -m "Deploy from Dokploy"`
	];

	// Run setup commands
	await execAsync(`(cd ${buildAppDirectory} && ${setupCommands.join(" && ")}) >> ${logPath} 2>&1`);

	// Run push separately to avoid leaking token in logs
	try {
		await execAsync(`git push -f ${remoteUrl} main`, { cwd: buildAppDirectory });
		fs.appendFileSync(logPath, "\n✅ Successfully pushed to Hugging Face Spaces.\n");
	} catch (error) {
		const errorMessage = error instanceof Error ? error.message : String(error);
		const redactedError = errorMessage.replace(hfToken, "HF_TOKEN_REDACTED");
		fs.appendFileSync(logPath, `\n❌ Failed to push to Hugging Face Spaces: ${redactedError}\n`);
		throw new Error("Hugging Face push failed");
	}
};
