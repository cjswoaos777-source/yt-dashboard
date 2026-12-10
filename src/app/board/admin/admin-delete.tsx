"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { AdminItem } from "@/lib/board";
import { send } from "../send";

export function AdminDelete() {
    const token = useRef("");
    const [item, setItem] = useState<AdminItem | null>(null);
    const [message, setMessage] = useState("불러오는 중");
    const [busy, setBusy] = useState(false);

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

    if (!item) return <div className="vh-card bd-post"><p role="status">{message}</p><Link href="/board" className="vh-more">게시판으로</Link></div>;
    return (
        <div className="vh-card bd-post">
            <div className="bd-by"><b>{item.nick}</b><span>{item.kind === "post" ? "글" : "댓글"}</span></div>
            {item.title && <h2>{item.title}</h2>}
            <p className="bd-body">{item.body}</p>
            <div className="bd-end">
                <small>{item.kind === "post" ? "댓글까지 함께 지워지고, " : ""}되돌릴 수 없어요.</small>
                <button type="button" className="vh-cta" onClick={remove} disabled={busy}>{busy ? "지우는 중" : "지우기"}</button>
            </div>
        </div>
    );
}
