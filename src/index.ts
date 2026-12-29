import "dotenv/config";

import { TelegramClient } from "teleproto";
import { StoreSession } from "teleproto/sessions";
import { NewMessage } from "teleproto/events";
import { createInterface } from "node:readline/promises";
import { startLlamaServer } from "./llama.js";
import { Character } from "./character/Character.js";

const character = new Character();

function requiredEnv(name: string): string {
	const value = process.env[name]?.trim();

	if (!value) {
		throw new Error(`Не задана переменная окружения ${name}`);
	}

	return value;
}

const apiId = Number(requiredEnv("TG_API_ID"));
const apiHash = requiredEnv("TG_API_HASH");

if (!Number.isSafeInteger(apiId) || apiId <= 0) {
	throw new Error("TG_API_ID должен быть положительным числом");
}

const telegram = new TelegramClient(
	new StoreSession("telegram-session"),
	apiId,
	apiHash,
	{ connectionRetries: 5 },
);

const rl = createInterface({
	input: process.stdin,
	output: process.stdout,
});

async function main(): Promise<void> {
	let llama: Awaited<ReturnType<typeof startLlamaServer>> | undefined;

	try {
		llama = await startLlamaServer();

		await telegram.start({
			phoneNumber: () => rl.question("Номер телефона: "),
			phoneCode: () => rl.question("Код Telegram: "),
			password: () => rl.question("Пароль 2FA (если есть): "),
			onError: async (error) => {
				console.error("Ошибка авторизации:", error);
				return false;
			},
		});

		const me = await telegram.getMe();
		console.log("Авторизован:", me.username ?? me.id.toString());

		const allowedUserId = "911923113";

		if (!/^\d+$/.test(allowedUserId)) {
			throw new Error("Некорректный TG_TARGET_USER_ID в .env");
		}

		telegram.addEventHandler(
			async (event) => {
				const message = event.message;
				const senderId = message.senderId?.toString();

				if (message.out) return;
				if (senderId !== allowedUserId) return;

				const text = message.message.trim();
				if (!text) return;

				console.log("Входящее сообщение:", {
					id: message.id,
					senderId: message.senderId?.toString(),
					out: message.out,
					text: message.message,
				});

				try {
					const answer = await character.reply(message.message);

					await message.respond({ message: answer });
					console.log("Ответ LLM отправлен:", answer);
				} catch (error) {
					console.error("Ошибка обработки сообщения:", error);
				}
			},
			new NewMessage({ incoming: true }),
		);

		console.log("Telegram-клиент запущен. Ожидаю сообщения.");
	} catch (error) {
		console.error("Ошибка приложения:", error);
		process.exitCode = 1;
	} finally {
		rl.close();
	}
}

main().catch((error: unknown) => {
	console.error("Критическая ошибка:", error);
	process.exitCode = 1;
});
