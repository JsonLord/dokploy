import { useEffect, useState, useRef } from "react";
import { Terminal } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";

interface Props {
	hfToken?: string | null;
	hfSpaceOwner?: string | null;
	hfSpaceName?: string | null;
}

export const HuggingFaceLogs = ({ hfToken, hfSpaceOwner, hfSpaceName }: Props) => {
	const [logs, setLogs] = useState<string[]>([]);
	const scrollRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (!hfToken || !hfSpaceOwner || !hfSpaceName) return;

		const spaceId = `${hfSpaceOwner}/${hfSpaceName}`;
		const url = `https://huggingface.co/api/spaces/${spaceId}/logs/run`;

		const eventSource = new EventSource(url);
		// Note: EventSource doesn't natively support headers like Authorization.
		// For HF API, we might need to pass the token in the URL or use a polyfill/fetch.
		// Actually, HF logs SSE usually requires Auth.
		// If EventSource doesn't work, we'll use fetch.

        // Let's use fetch-based SSE as in our server-side implementation for consistency and auth support.
        const ctrl = new AbortController();

        const startStreaming = async () => {
            try {
                const response = await fetch(url, {
                    headers: {
                        Authorization: `Bearer ${hfToken}`,
                        Accept: "text/event-stream",
                    },
                    signal: ctrl.signal
                });

                if (!response.body) return;

                const reader = response.body.getReader();
                const decoder = new TextDecoder();

                while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;

                    const chunk = decoder.decode(value, { stream: true });
                    const lines = chunk.split('\n');
                    for (const line of lines) {
                        if (line.startsWith('data: ')) {
                            const content = line.slice(6);
                            setLogs(prev => [...prev.slice(-100), content]); // Keep last 100 lines
                        }
                    }
                }
            } catch (err) {
                if (err instanceof Error && err.name === 'AbortError') return;
                setLogs(prev => [...prev, `Error: ${err instanceof Error ? err.message : String(err)}`]);
            }
        };

        startStreaming();

		return () => {
			ctrl.abort();
		};
	}, [hfToken, hfSpaceOwner, hfSpaceName]);

	useEffect(() => {
		if (scrollRef.current) {
			scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
		}
	}, [logs]);

	return (
		<Card className="bg-black text-white mt-4">
			<CardHeader className="py-3 px-4 border-b border-gray-800">
				<CardTitle className="text-sm font-mono flex items-center gap-2">
					<Terminal className="size-4" />
					Hugging Face Run Logs
				</CardTitle>
			</CardHeader>
			<CardContent className="p-0">
				<ScrollArea className="h-[400px] w-full p-4 font-mono text-xs">
					<div ref={scrollRef}>
						{logs.length === 0 && <div className="text-gray-500">Waiting for logs...</div>}
						{logs.map((log, i) => (
							<div key={i} className="whitespace-pre-wrap mb-1">
                                {log.includes("ERROR") || log.includes("FATAL") ? (
                                    <span className="text-red-400 font-bold">{log}</span>
                                ) : log.includes("WARN") ? (
                                    <span className="text-yellow-400">{log}</span>
                                ) : (
                                    <span>{log}</span>
                                )}
							</div>
						))}
					</div>
				</ScrollArea>
			</CardContent>
		</Card>
	);
};
