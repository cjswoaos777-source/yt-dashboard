type Reply = { ok: boolean; id?: number; message?: string };

export async function send<T = unknown>(data: Record<string, unknown>): Promise<Reply & Partial<T>> {
    try {
        const r = await fetch("/api/board", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data),
        });
        return await r.json();
    } catch {
        return { ok: false, message: "연결이 안 돼요. 잠시 뒤 다시 시도해 주세요." } as Reply & Partial<T>;
    }
}
