import { Queue, type RepeatableJob } from "bullmq";
import { logger } from "./logger.js";
import type { QueueJob } from "./schema.js";

export const jobQueue =
	process.env.BUILDING === "true"
		? (() => {
				const createRecursiveProxy = (name: string): any => {
					const target: any = () => {};
					target[Symbol.iterator] = [][Symbol.iterator];
					target[Symbol.toPrimitive] = (hint: string) => (hint === "number" ? 0 : "");

					return new Proxy(target, {
						get(t, prop) {
							if (prop === "then") return undefined;

							if (prop === "length") return 0;
							if (prop === Symbol.iterator || prop === Symbol.toPrimitive) {
								return t[prop as keyof typeof t];
							}

							if (typeof prop === "string" && prop in Array.prototype) {
								const val = (Array.prototype as any)[prop];
								return typeof val === "function" ? val.bind([]) : val;
							}

							if (typeof prop === "symbol") {
								return undefined;
							}

							return createRecursiveProxy(`${name}.${String(prop)}`);
						},
						apply(t, thisArg, argArray) {
							console.warn(`Schedules Queue call attempted during build: ${name}()`);
							return Promise.resolve(createRecursiveProxy(`${name}()`));
						},
						set() {
							return true;
						},
					});
				};
				return createRecursiveProxy("jobQueue");
			})()
		: new Queue("backupQueue", {
				connection: {
					url: process.env.REDIS_URL!,
				},
				defaultJobOptions: {
					removeOnComplete: true,
					removeOnFail: true,
				},
			});

export const cleanQueue = async () => {
	try {
		await jobQueue.obliterate({ force: true });
		logger.info("Queue Cleaned");
	} catch (error) {
		logger.error("Error cleaning queue:", error);
	}
};

export const scheduleJob = (job: QueueJob) => {
	if (job.type === "backup") {
		jobQueue.add(job.backupId, job, {
			repeat: {
				pattern: job.cronSchedule,
			},
		});
	} else if (job.type === "server") {
		jobQueue.add(`${job.serverId}-cleanup`, job, {
			repeat: {
				pattern: job.cronSchedule,
			},
		});
	} else if (job.type === "schedule") {
		jobQueue.add(job.scheduleId, job, {
			repeat: {
				pattern: job.cronSchedule,
				tz: job.timezone || "UTC",
			},
		});
	} else if (job.type === "volume-backup") {
		jobQueue.add(job.volumeBackupId, job, {
			repeat: {
				pattern: job.cronSchedule,
			},
		});
	}
};

export const removeJob = async (data: QueueJob) => {
	if (data.type === "backup") {
		const { backupId, cronSchedule } = data;
		const result = await jobQueue.removeRepeatable(backupId, {
			pattern: cronSchedule,
		});
		return result;
	}
	if (data.type === "server") {
		const { serverId, cronSchedule } = data;
		const result = await jobQueue.removeRepeatable(`${serverId}-cleanup`, {
			pattern: cronSchedule,
		});
		return result;
	}
	if (data.type === "schedule") {
		const { scheduleId, cronSchedule } = data;
		const result = await jobQueue.removeRepeatable(scheduleId, {
			pattern: cronSchedule,
		});
		return result;
	}
	if (data.type === "volume-backup") {
		const { volumeBackupId, cronSchedule } = data;
		const result = await jobQueue.removeRepeatable(volumeBackupId, {
			pattern: cronSchedule,
		});
		return result;
	}
	return false;
};

export const getJobRepeatable = async (
	data: QueueJob,
): Promise<RepeatableJob | null> => {
	const repeatableJobs = (await jobQueue.getRepeatableJobs()) as RepeatableJob[];
	if (data.type === "backup") {
		const { backupId } = data;
		const job = repeatableJobs.find((j) => j.name === backupId);
		return job ? job : null;
	}
	if (data.type === "server") {
		const { serverId } = data;
		const job = repeatableJobs.find((j) => j.name === `${serverId}-cleanup`);
		return job ? job : null;
	}
	if (data.type === "schedule") {
		const { scheduleId } = data;
		const job = repeatableJobs.find((j) => j.name === scheduleId);
		return job ? job : null;
	}
	if (data.type === "volume-backup") {
		const { volumeBackupId } = data;
		const job = repeatableJobs.find((j) => j.name === volumeBackupId);
		return job ? job : null;
	}
	return null;
};
