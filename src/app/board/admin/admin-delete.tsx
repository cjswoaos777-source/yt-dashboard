"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { AdminItem } from "@/lib/board";
import { send } from "../send";

/** 알림 메일 링크로 여는 운영자 화면: 운영자로 답글 달기, 지우기 */
export function AdminDelete() {
    const token = useRef("");
    const [item, setItem] = useState<AdminItem | null>(null);
    const [message, setMessage] = useState("불러오는 중");
    const [busy, setBusy] = useState(false);
    const [replied, setReplied] = useState<number | null>(null);
    const [error, setError] = useState("");

    useEffect(() => {
        if (!token.current) {
            token.current = window.location.hash.slice(1);
            // 방문 통계(GA)가 주소를 읽기 전에 토큰을 주소창에서 지운다
            window.history.replaceState(window.history.state, "", window.location.pathname);
        }
        send<{ item: AdminItem }>({ action: "admin-get", token: token.current }).then((r) => {
            if (r.ok && r.item) setItem(r.item);
            else setMessage(r.message ?? "불러오지 못했어요.");
        });
    }, []);

    async function remove() {
        setBusy(true);
        const r = await send({ action: "admin-delete", token: token.current });
        setBusy(false);
        setItem(null);
        setMessage(r.ok ? "지웠어요." : (r.message ?? "지우지 못했어요."));
    }

    async function reply(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const form = e.currentTarget;
        setBusy(true);
        setError("");
        const r = await send<{ post: number }>({ action: "admin-reply", token: token.current, body: new FormData(form).get("body") });
        setBusy(false);
        if (!r.ok) return setError(r.message ?? "올리지 못했어요.");
        form.reset();
        setReplied(r.post ?? item?.post ?? null);
    }

    if (!item) return <div className="vh-card bd-post"><p role="status">{message}</p><Link href="/board" className="vh-more">게시판으로</Link></div>;
    return (
        <>
            <div className="vh-card bd-post">
                <div className="bd-by"><b>{item.nick}</b><span>{item.kind === "post" ? "글" : "댓글"}</span></div>
                {item.title && <h2>{item.title}</h2>}
                <p className="bd-body">{item.body}</p>
                <Link href={`/board/${item.post}`} className="vh-more">글 보기</Link>
            </div>
            <form onSubmit={reply} className="vh-card bd-form">
                <label>운영자로 답글 달기<textarea name="body" rows={4} maxLength={1000} required /></label>
                {error && <p className="bd-error" role="alert">{error}</p>}
                {replied && <p role="status">답글을 달았어요. <Link href={`/board/${replied}`}>글에서 보기</Link></p>}
                <div className="bd-end">
                    <small>&apos;운영자&apos; 표시가 붙은 댓글로 {item.kind === "post" ? "이 글" : "이 댓글이 달린 글"}에 올라가요.</small>
                    <button type="submit" className="vh-cta" disabled={busy}>{busy ? "올리는 중" : "답글 달기"}</button>
                </div>
            </form>
            <div className="vh-card bd-end">
                <small>{item.kind === "post" ? "댓글까지 함께 지워지고, " : ""}되돌릴 수 없어요.</small>
                <button type="button" className="vh-cta bd-danger" onClick={remove} disabled={busy}>{busy ? "처리 중" : "지우기"}</button>
            </div>
        </>
    );
}
