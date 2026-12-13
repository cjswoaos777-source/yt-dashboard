import { NextResponse } from "next/server";
import { adminDelete, adminGet, adminReply, remove, write } from "@/lib/board";
import { isToken } from "@/lib/subscribe";

/** 자유게시판 쓰기·지우기. 길이·링크·횟수 검사는 DB 함수가 하고, 여기서는 답을 우리말로 바꾼다. */
export const dynamic = "force-dynamic";

const ok = (data: Record<string, unknown> = {}) => NextResponse.json({ ok: true, ...data });
const fail = (message: string, status = 400) => NextResponse.json({ ok: false, message }, { status });

const WRITE_ERRORS: Record<string, [string, number?]> = {
    closed: ["지금은 새 글을 받지 않아요.", 503],
    nick: ["닉네임은 12자까지 쓸 수 있어요."],
    reserved: ["쓸 수 없는 닉네임이에요."],
    title: ["제목을 1~60자로 써 주세요."],
    body: ["내용이 비었거나 너무 길어요. 글은 3,000자, 댓글은 500자까지예요."],
    pw: ["비밀번호를 4~20자로 써 주세요."],
    link: ["광고를 막으려고 링크는 받지 않아요. 주소를 빼고 올려 주세요."],
    wait: ["방금 올리셨어요. 20초 뒤에 다시 올려 주세요.", 429],
    busy: ["글이 몰려 잠시 쉬고 있어요. 나중에 다시 올려 주세요.", 429],
    missing: ["이미 지워진 글이에요.", 404],
    full: ["이 글에는 댓글을 더 달 수 없어요."],
};

// 눈에 안 보이는 글자(제어 문자·폭 없는 글자·글 방향 바꾸기)를 뺀다. 이모지를 잇는 글자(200D)는 둔다
const clean = (v: unknown) =>
    typeof v === "string" ? v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000B-\u001F\u007F​⁠‪-‮⁦-⁩﻿]/g, "").trim() : "";
const isId = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;

export async function POST(req: Request) {
    let b: Record<string, unknown>;
    try {
        b = await req.json();
    } catch {
        return fail("잘못된 요청이에요.");
    }
    if (!b || typeof b !== "object") return fail("잘못된 요청이에요.");
    // Vercel 이 붙이는 접속 주소. DB 에는 해시로 하루만 남는다 (도배 막기)
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
    const pw = typeof b.pw === "string" ? b.pw.replaceAll("\u0000", "") : "";

    try {
        if (b.action === "post" || b.action === "comment") {
            // 사람 눈에 안 보이는 칸이 채워져 왔으면 자동 입력 프로그램이다. 성공한 척하고 버린다
            if (b.website) return ok();
            const isPost = b.action === "post";
            if (!isPost && !isId(b.postId)) return fail("잘못된 요청이에요.");
            const r = await write({
                postId: isPost ? null : (b.postId as number),
                nick: clean(b.nick).replace(/\s+/g, " "),
                title: isPost ? clean(b.title).replace(/\s+/g, " ") : "",
                body: clean(b.body),
                pw,
                ip,
            });
            if (r.error) return fail(...(WRITE_ERRORS[r.error] ?? ["올리지 못했어요."]));
            return ok({ id: r.id });
        }
        if (b.action === "delete") {
            if (!isId(b.postId) || (b.commentId != null && !isId(b.commentId))) return fail("잘못된 요청이에요.");
            const r = await remove(b.postId, (b.commentId as number | undefined) ?? null, pw, ip);
            if (r === "wrong") return fail("비밀번호가 달라요.", 403);
            if (r === "busy") return fail("여러 번 틀렸어요. 한 시간 뒤에 다시 해 주세요.", 429);
            if (r === "missing") return fail("이미 지워진 글이에요.", 404);
            return ok();
        }
        if (b.action === "admin-get" || b.action === "admin-delete" || b.action === "admin-reply") {
            if (!isToken(b.token)) return fail("링크가 잘못됐어요.");
            if (b.action === "admin-reply") {
                const r = await adminReply(b.token, clean(b.body));
                if (r.error === "body") return fail("답글을 1~1,000자로 써 주세요.");
                if (r.error) return fail("이미 지워진 글이에요.", 404);
                return ok({ id: r.id, post: r.post });
            }
            if (b.action === "admin-get") {
                const item = await adminGet(b.token);
                return item ? ok({ item }) : fail("이미 지워진 글이에요.", 404);
            }
            return (await adminDelete(b.token)) === "ok" ? ok() : fail("이미 지워진 글이에요.", 404);
        }
    } catch (e) {
        console.error("[board]", e instanceof Error ? e.message : e);
        return fail("잠시 뒤 다시 시도해 주세요.", 500);
    }
    return fail("잘못된 요청이에요.");
}
