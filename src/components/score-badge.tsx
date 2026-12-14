import { scoreLabel } from "@/lib/format";

type Props = {
  score: number;
  label?: string;
  size?: "sm" | "md" | "lg";
  count?: number;
};

export function ScoreBadge({ score, label, size = "md", count }: Props) {
  const dimensions = {
    sm: "h-8 w-9 text-sm",
    md: "h-10 w-11 text-base",
    lg: "h-14 w-14 text-xl",
  }[size];
  const isNew = count === 0;

  return (
    <div className="flex items-center gap-2">
      <div
        className={`grid ${dimensions} place-items-center rounded-lg rounded-bl-none ${
          isNew ? "bg-sand text-teal-dark ring-1 ring-teal/20" : "bg-teal-dark text-white"
        } font-extrabold`}
      >
        {isNew ? "Mới" : score.toFixed(1)}
      </div>
      <div>
        <div className="text-sm font-bold text-ink">
          {isNew ? "Chưa có đánh giá" : (label ?? scoreLabel(score))}
        </div>
        {!isNew && count !== undefined ? <div className="text-xs text-muted">{count} đánh giá</div> : null}
      </div>
    </div>
  );
}
