import {
	deployApplication,
	deployCompose,
	deployPreviewApplication,
	rebuildApplication,
	rebuildCompose,
	rebuildPreviewApplication,
	updateApplicationStatus,
	updateCompose,
	updatePreviewDeployment,
} from "@dokploy/server";
import { type Job, Worker } from "bullmq";
import type { DeploymentJob } from "./queue-types";
import { redisConfig } from "./redis-connection";

const workerOptions = {
	autorun: false,
	connection: redisConfig,
};

export const deploymentWorker =
	process.env.BUILDING === "true"
		? (() => {
				const createRecursiveProxy = (name: string): any => {
					const target: any = () => {};
					target[Symbol.iterator] = [][Symbol.iterator];
					target[Symbol.toPrimitive] = (hint: string) => (hint === "number" ? 0 : "");

					return new Proxy(target, {
						get(t, prop) {
							if (prop === "then") return undefined;
							if (prop === "on") return () => {};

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
							console.warn(`Worker call attempted during build: ${name}()`);
							return Promise.resolve(createRecursiveProxy(`${name}()`));
						},
						set() {
							return true;
						},
					});
				};
				return createRecursiveProxy("deploymentWorker");
			})()
		: new Worker(
				"deployments",
				async (job: Job<DeploymentJob>) => {
					try {
						if (job.data.applicationType === "application") {
							await updateApplicationStatus(job.data.applicationId, "running");

							if (job.data.type === "redeploy") {
								await rebuildApplication({
									applicationId: job.data.applicationId,
									titleLog: job.data.titleLog,
									descriptionLog: job.data.descriptionLog,
								});
							} else if (job.data.type === "deploy") {
								await deployApplication({
									applicationId: job.data.applicationId,
									titleLog: job.data.titleLog,
									descriptionLog: job.data.descriptionLog,
								});
							}
						} else if (job.data.applicationType === "compose") {
							await updateCompose(job.data.composeId, {
								composeStatus: "running",
							});
							if (job.data.type === "deploy") {
								await deployCompose({
									composeId: job.data.composeId,
									titleLog: job.data.titleLog,
									descriptionLog: job.data.descriptionLog,
								});
							} else if (job.data.type === "redeploy") {
								await rebuildCompose({
									composeId: job.data.composeId,
									titleLog: job.data.titleLog,
									descriptionLog: job.data.descriptionLog,
								});
							}
						} else if (job.data.applicationType === "application-preview") {
							await updatePreviewDeployment(job.data.previewDeploymentId, {
								previewStatus: "running",
							});

							if (job.data.type === "redeploy") {
								await rebuildPreviewApplication({
									applicationId: job.data.applicationId,
									titleLog: job.data.titleLog,
									descriptionLog: job.data.descriptionLog,
									previewDeploymentId: job.data.previewDeploymentId,
								});
							} else if (job.data.type === "deploy") {
								await deployPreviewApplication({
									applicationId: job.data.applicationId,
									titleLog: job.data.titleLog,
									descriptionLog: job.data.descriptionLog,
									previewDeploymentId: job.data.previewDeploymentId,
								});
							}
						}
					} catch (error) {
						console.log("Error", error);
					}
				},
				workerOptions,
			);
