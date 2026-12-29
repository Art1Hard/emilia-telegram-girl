export interface IConversationMessage {
	role: "user" | "assistant";
	content: string;
}

export type HistoryMassages = {
	userMsg: string;
	assistantMsg: string;
};

export type CharacterTone =
	| "теплый"
	| "радостный"
	| "игривый"
	| "нейтральный"
	| "серьёзный"
	| "раздражённый"
	| "грустный"
	| "возбуждённый"
	| "смущённый";

export interface ICharacterThought {
	emotion: string;
	tone: CharacterTone;
	goal: string;
	reply_guidance: string;
	length: "короткий" | "средний" | "длинный";
	facts: string[];
	avoid: string[];
}
