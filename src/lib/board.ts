import "server-only";
import { supabase } from "@/lib/supabase";

/*
 * [2026-12-10] 자유게시판(/board). 저장·검사·비밀번호 확인은 모두 Supabase 함수가 한다
 * (utube_rank/sql/steps/26_board.sql). 표에는 직접 못 닿고, 함수는 비밀번호를 돌려주지 않는다.
 * 새 글 알림 메일과 글 받기 멈춤은 utube_rank/board_mail.py.
 */
export type Comment = { id: number; nick: string; body: string; at: string; admin?: boolean };
export type Post = { id: number; nick: string; title: string; body: string; at: string; comments: Comment[] };
export type PostRow = { id: number; nick: string; title: string; at: string; comments: number };

async function call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await supabase().rpc(fn, args);
    if (error) throw new Error(`${fn}: ${error.message}`);
    return data as T;
}

export const listPosts = (page: number) =>
    call<{ posts: PostRow[]; page: number; pages: number }>("board_list", { p_page: page });
export const getPost = (id: number) => call<Post | null>("board_get", { p_id: id });
export const write = (v: { postId: number | null; nick: string; title: string; body: string; pw: string; ip: string }) =>
    call<{ id?: number; error?: string }>("board_write", {
        p_post: v.postId, p_nick: v.nick, p_title: v.title, p_body: v.body, p_pw: v.pw, p_ip: v.ip,
    });
export const remove = (postId: number, commentId: number | null, pw: string, ip: string) =>
    call<string>("board_delete", { p_post: postId, p_comment: commentId, p_pw: pw, p_ip: ip });

export type AdminItem = { kind: "post" | "comment"; post: number; nick: string; title: string | null; body: string };
export const adminGet = (token: string) => call<AdminItem | null>("board_admin_get", { p_token: token });
export const adminDelete = (token: string) => call<string>("board_admin_delete", { p_token: token });
/** [2026-12-13] 운영자 답글. 닉네임은 '운영자'로 고정, 사이트에 운영자 표시가 붙는다 (27_board_reply.sql) */
export const adminReply = (token: string, body: string) =>
    call<{ id?: number; post?: number; error?: string }>("board_admin_reply", { p_token: token, p_body: body });

/** 오늘 글은 시각, 그 전 글은 날짜 (한국 시간) */
export function when(iso: string) {
    const day = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });
    const d = new Date(iso);
    return day(d) === day(new Date())
        ? d.toLocaleTimeString("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hour12: false })
        : day(d).replaceAll("-", ".");
}
