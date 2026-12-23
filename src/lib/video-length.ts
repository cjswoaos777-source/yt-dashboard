/**
 * [2026-12-23] 순위의 영상 길이 표시와 '길이' 버튼 (게시판 글 7 요청).
 * 구간은 [min, max) 초. 쇼츠 상한이 181초라 '1~3분'은 181초까지 넣는다 (3:01 쇼츠가 '3~10분'에 가지 않게).
 */
export type LengthKey = "lt1" | "1to3" | "3to10" | "10to30" | "30to60" | "gte60";

export const LENGTHS: { key: LengthKey; label: string; min: number; max: number | null }[] = [
    { key: "lt1", label: "1분 미만", min: 1, max: 60 },
    { key: "1to3", label: "1~3분", min: 60, max: 182 },
    { key: "3to10", label: "3~10분", min: 182, max: 600 },
    { key: "10to30", label: "10~30분", min: 600, max: 1800 },
    { key: "30to60", label: "30분~1시간", min: 1800, max: 3600 },
    { key: "gte60", label: "1시간 이상", min: 3600, max: null },
];

/** 쇼츠가 있을 수 있는 구간. 쇼츠를 고르면 나머지는 늘 비어서 감춘다. */
export const SHORTS_LENGTHS: LengthKey[] = ["lt1", "1to3"];

export function parseLength(v: string | null): LengthKey | null {
    return LENGTHS.find((l) => l.key === v)?.key ?? null;
}

/** 754 → '12:34', 3725 → '1:02:05'. 길이를 모르면 null. */
export function fmtLength(sec: number | null | undefined): string | null {
    if (!sec || sec <= 0) return null;
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = String(sec % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}
