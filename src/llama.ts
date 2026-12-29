import { spawn, type ChildProcess } from "node:child_process";

const LLAMA_EXE = String.raw`N:\AI\llama-cpp\llama-server.exe`;
const MODEL_PATH = String.raw`N:\AI\llm-models\Qwen3-8B-Q4_K_M.gguf`;

const BASE_URL = "http://127.0.0.1:8080";
const START_TIMEOUT = 300_000;

interface LlamaServer {
	process: ChildProcess | null;
	owned: boolean;
	stop: () => Promise<void>;
}

async function isLlamaReady(): Promise<boolean> {
	try {
		const response = await fetch(`${BASE_URL}/v1/models`, {
			signal: AbortSignal.timeout(1500),
		});

		if (!response.ok) return false;

		const data = (await response.json()) as {
			data?: unknown[];
		};

		return Array.isArray(data.data) && data.data.length > 0;
	} catch {
		return false;
	}
}

const sleep = (ms: number) =>
	new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function startLlamaServer(): Promise<LlamaServer> {
	// Если сервер уже работает, не запускаем второй экземпляр.
	if (await isLlamaReady()) {
		console.log("llama-server уже запущен и готов.");
		return {
			process: null,
			owned: false,
			stop: async () => {},
		};
	}

	console.log("Запускаю llama-server...");

	const child = spawn(
		LLAMA_EXE,
		[
			"-m",
			MODEL_PATH,
			"--port",
			"8080",
			"-ngl",
			"99",
			"-c",
			"8192",
			"-np",
			"1",
			"--host",
			"127.0.0.1",
		],
		{
			stdio: "inherit",
			windowsHide: false,
		},
	);

	let spawnError: Error | undefined;

	child.on("error", (error) => {
		spawnError = error;
		console.error("Ошибка запуска llama-server:", error.message);
	});

	const stop = async () => {
		if (child.exitCode !== null || child.signalCode !== null) return;
		if (child.killed) return;

		child.kill();

		await Promise.race([
			new Promise<void>((resolve) => child.once("close", () => resolve())),
			sleep(5000).then(() => {
				if (child.exitCode === null && child.signalCode === null) {
					child.kill("SIGKILL");
				}
			}),
		]);
	};

	try {
		const deadline = Date.now() + START_TIMEOUT;

		while (Date.now() < deadline) {
			if (spawnError) throw spawnError;

			if (child.exitCode !== null || child.signalCode !== null) {
				throw new Error(
					`llama-server завершился до готовности (код ${child.exitCode}).`,
				);
			}

			if (await isLlamaReady()) {
				console.log("llama-server готов к работе.");
				return { process: child, owned: true, stop };
			}

			await sleep(1000);
		}

		throw new Error("llama-server не запустился за 300 секунд.");
	} catch (error) {
		await stop();
		throw error;
	}
}
