import { generateReply, generateThought } from "../ai.js";
import { HistoryMassages, IConversationMessage } from "../types/index.js";

export class Character {
	private history: IConversationMessage[] = [];

	private readonly maxHistoryMessages = 14;

	async reply(userMessage: string): Promise<string> {
		const text = userMessage.trim();

		if (!text) {
			throw new Error("Сообщение не должно быть пустым");
		}

		const thought = await generateThought(text, this.history);

		console.log(`Мысли:
			Эмоция: ${thought.emotion}, Помощь в ответе: ${thought.reply_guidance}, Избегать: ${thought.avoid}`);

		const answer = await generateReply(text, this.history, thought);

		this.addMassagesToHistory({ userMsg: text, assistantMsg: answer });
		console.log(
			"История: " + this.history.map((h) => `${h.role}: ${h.content}`),
		);

		return answer;
	}

	private addMassagesToHistory({
		userMsg,
		assistantMsg,
	}: HistoryMassages): void {
		this.history.push(
			{ role: "user", content: userMsg },
			{ role: "assistant", content: assistantMsg },
		);

		if (this.history.length <= this.maxHistoryMessages) return;
		this.history = this.history.slice(-this.maxHistoryMessages);
	}

	clearHistory(): void {
		this.history = [];
	}
}
