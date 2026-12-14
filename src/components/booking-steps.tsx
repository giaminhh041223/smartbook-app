import { Icon } from "./icons";

const STEPS = ["Thông tin", "Xác nhận", "Hoàn tất"];

export function BookingSteps({ current }: { current: 1 | 2 | 3 }) {
  return (
    <ol className="mb-5 flex items-center gap-2 text-xs font-semibold">
      {STEPS.map((label, index) => {
        const step = (index + 1) as 1 | 2 | 3;
        const completed = step < current;
        const active = step === current;
        return (
          <li key={label} className="flex flex-1 items-center gap-2">
            <span
              className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border text-[11px] font-extrabold ${
                completed
                  ? "border-teal-dark bg-teal-dark text-white"
                  : active
                    ? "border-teal bg-teal/10 text-teal-dark"
                    : "border-line bg-white text-muted"
              }`}
              aria-current={active ? "step" : undefined}
            >
              {completed ? <Icon name="check" size={14} /> : step}
            </span>
            <span className={active ? "text-ink" : completed ? "text-teal-dark" : "text-muted"}>{label}</span>
            {index < STEPS.length - 1 ? <span className="ml-auto hidden h-px flex-1 bg-line sm:block" /> : null}
          </li>
        );
      })}
    </ol>
  );
}
