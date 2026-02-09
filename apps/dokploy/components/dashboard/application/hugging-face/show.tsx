import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import {
	Form,
	FormControl,
	FormField,
	FormItem,
	FormLabel,
	FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { api } from "@/utils/api";
import { useEffect } from "react";
import { HuggingFaceLogs } from "./logs";

const huggingFaceSchema = z.object({
	hfToken: z.string().optional(),
	hfSpaceName: z.string().optional(),
	hfSpaceOwner: z.string().optional(),
	hfDeploymentEnabled: z.boolean(),
	selfHealingEnabled: z.boolean(),
	julesApiKey: z.string().optional(),
	maxSelfHealingRetries: z.number().min(1).max(10),
});

type HuggingFaceForm = z.infer<typeof huggingFaceSchema>;

interface Props {
	applicationId: string;
}

export const ShowHuggingFace = ({ applicationId }: Props) => {
	const utils = api.useUtils();
	const { data } = api.application.one.useQuery({ applicationId });
	const { mutateAsync, isLoading } = api.application.saveHuggingFaceConfig.useMutation();

	const form = useForm<HuggingFaceForm>({
		defaultValues: {
			hfToken: data?.hfToken || "",
			hfSpaceName: data?.hfSpaceName || "",
			hfSpaceOwner: data?.hfSpaceOwner || "",
			hfDeploymentEnabled: data?.hfDeploymentEnabled || false,
			selfHealingEnabled: data?.selfHealingEnabled || false,
			julesApiKey: data?.julesApiKey || "",
			maxSelfHealingRetries: data?.maxSelfHealingRetries || 3,
		},
		resolver: zodResolver(huggingFaceSchema),
	});

	useEffect(() => {
		if (data) {
			form.reset({
				hfToken: data.hfToken || "",
				hfSpaceName: data.hfSpaceName || "",
				hfSpaceOwner: data.hfSpaceOwner || "",
				hfDeploymentEnabled: data.hfDeploymentEnabled || false,
				selfHealingEnabled: data.selfHealingEnabled || false,
				julesApiKey: data.julesApiKey || "",
				maxSelfHealingRetries: data.maxSelfHealingRetries || 3,
			});
		}
	}, [data, form]);

	const onSubmit = async (formData: HuggingFaceForm) => {
		await mutateAsync({
			applicationId,
			...formData,
		})
			.then(() => {
				toast.success("Hugging Face configuration saved");
				utils.application.one.invalidate({ applicationId });
			})
			.catch(() => {
				toast.error("Error saving Hugging Face configuration");
			});
	};

	return (
		<Card className="bg-background">
			<CardHeader>
				<CardTitle className="text-xl">Hugging Face Spaces</CardTitle>
				<CardDescription>
					Configure deployment to Hugging Face Spaces and self-healing.
				</CardDescription>
			</CardHeader>
			<CardContent>
				<Form {...form}>
					<form
						onSubmit={form.handleSubmit(onSubmit)}
						className="grid w-full gap-4"
					>
						<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
							<FormField
								control={form.control}
								name="hfToken"
								render={({ field }) => (
									<FormItem>
										<FormLabel>HF Token</FormLabel>
										<FormControl>
											<Input type="password" placeholder="hf_..." {...field} />
										</FormControl>
										<FormMessage />
									</FormItem>
								)}
							/>
							<FormField
								control={form.control}
								name="hfSpaceOwner"
								render={({ field }) => (
									<FormItem>
										<FormLabel>Space Owner (Username/Org)</FormLabel>
										<FormControl>
											<Input placeholder="username" {...field} />
										</FormControl>
										<FormMessage />
									</FormItem>
								)}
							/>
							<FormField
								control={form.control}
								name="hfSpaceName"
								render={({ field }) => (
									<FormItem>
										<FormLabel>Space Name</FormLabel>
										<FormControl>
											<Input placeholder="my-awesome-space" {...field} />
										</FormControl>
										<FormMessage />
									</FormItem>
								)}
							/>
							<FormField
								control={form.control}
								name="hfDeploymentEnabled"
								render={({ field }) => (
									<FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
										<div className="space-y-0.5">
											<FormLabel className="text-base">Enable HF Deployment</FormLabel>
										</div>
										<FormControl>
											<Switch
												checked={field.value}
												onCheckedChange={field.onChange}
											/>
										</FormControl>
									</FormItem>
								)}
							/>
						</div>

						<div className="mt-4 space-y-4 border-t pt-4">
							<CardTitle className="text-lg">Self-Healing (Jules AI)</CardTitle>
							<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
								<FormField
									control={form.control}
									name="julesApiKey"
									render={({ field }) => (
										<FormItem>
											<FormLabel>Jules API Key</FormLabel>
											<FormControl>
												<Input type="password" placeholder="API Key" {...field} />
											</FormControl>
											<FormMessage />
										</FormItem>
									)}
								/>
								<FormField
									control={form.control}
									name="maxSelfHealingRetries"
									render={({ field }) => (
										<FormItem>
											<FormLabel>Max Retries</FormLabel>
											<FormControl>
												<Input type="number" {...field} onChange={e => field.onChange(parseInt(e.target.value))} />
											</FormControl>
											<FormMessage />
										</FormItem>
									)}
								/>
								<FormField
									control={form.control}
									name="selfHealingEnabled"
									render={({ field }) => (
										<FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
											<div className="space-y-0.5">
												<FormLabel className="text-base">Enable Self-Healing</FormLabel>
											</div>
											<FormControl>
												<Switch
													checked={field.value}
													onCheckedChange={field.onChange}
												/>
											</FormControl>
										</FormItem>
									)}
								/>
							</div>
						</div>

						<div className="flex justify-end">
							<Button type="submit" isLoading={isLoading}>
								Save Configuration
							</Button>
						</div>
					</form>
				</Form>
			</CardContent>

			{data?.hfDeploymentEnabled && (
				<CardContent className="border-t pt-4">
					<HuggingFaceLogs
						hfToken={data?.hfToken}
						hfSpaceOwner={data?.hfSpaceOwner}
						hfSpaceName={data?.hfSpaceName}
					/>
				</CardContent>
			)}
		</Card>
	);
};
