"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { send } from "./send";

/** postId 가 있으면 댓글, 없으면 새 글 */
export function WriteForm({ postId }: { postId?: number }) {
    const router = useRouter();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const isPost = postId === undefined;

    async function submit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const form = e.currentTarget;
        setBusy(true);
        setError("");
        const r = await send({ ...Object.fromEntries(new FormData(form)), action: isPost ? "post" : "comment", postId });
        setBusy(false);
        if (!r.ok) return setError(r.message ?? "올리지 못했어요.");
        if (isPost) {
            router.push(r.id ? `/board/${r.id}` : "/board");
        } else {
            form.reset();
            router.refresh();
        }
    }

    return (
        <form onSubmit={submit} className={isPost ? "vh-card bd-form" : "bd-form"}>
            <div className="bd-two">
                <label>닉네임<input name="nick" maxLength={12} placeholder="익명" autoComplete="off" /></label>
                <label>비밀번호<input name="pw" type="password" minLength={4} maxLength={20} required placeholder="삭제용, 4자 이상" autoComplete="new-password" /></label>
            </div>
            {isPost && <label>제목<input name="title" maxLength={60} required autoComplete="off" /></label>}
            <label>{isPost ? "내용" : "댓글"}<textarea name="body" rows={isPost ? 10 : 3} maxLength={isPost ? 3000 : 500} required /></label>
            <input name="website" className="bd-trap" tabIndex={-1} autoComplete="off" aria-hidden="true" />
            {error && <p className="bd-error" role="alert">{error}</p>}
            <div className="bd-end">
                <small>링크는 올릴 수 없어요. 전화번호 같은 개인정보는 쓰지 마세요. 도배를 막으려고 접속 정보를 하루 보관해요. <Link href="/privacy#board">자세히</Link></small>
                <button type="submit" className="vh-cta" disabled={busy}>{busy ? "올리는 중" : isPost ? "올리기" : "댓글 달기"}</button>
            </div>
        </form>
    );
}

export function DeleteButton({ postId, commentId }: { postId: number; commentId?: number }) {
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    async function submit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setBusy(true);
        const r = await send({ action: "delete", postId, commentId, pw: new FormData(e.currentTarget).get("pw") });
        setBusy(false);
        if (!r.ok) return setError(r.message ?? "지우지 못했어요.");
        if (commentId === undefined) router.push("/board");
        router.refresh();
    }

    if (!open) return <button type="button" className="bd-del" onClick={() => setOpen(true)}>삭제</button>;
    return (
        <form onSubmit={submit} className="bd-delform">
            <input name="pw" type="password" required autoFocus placeholder="비밀번호" aria-label="비밀번호" autoComplete="off" />
            <button type="submit" className="bd-del" disabled={busy}>지우기</button>
            <button type="button" className="bd-del" onClick={() => { setOpen(false); setError(""); }}>취소</button>
            {error && <span className="bd-error" role="alert">{error}</span>}
        </form>
    );
}
