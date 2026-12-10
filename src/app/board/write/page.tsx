import Link from "next/link";
import { WriteForm } from "../forms";

export default function WritePage() {
    return (
        <main className="vh-main vh-article">
            <Link href="/board" className="vh-back">← 목록</Link>
            <header className="vh-phead"><h1>글쓰기</h1></header>
            <WriteForm />
        </main>
    );
}
