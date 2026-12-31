import { type ReactNode, useEffect, useId, useRef } from "react";

/** 화면 위에 여는 창. 닫기 버튼이나 Esc로 닫는다. */
export default function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      className="m-auto w-[min(40rem,calc(100%-2rem))] rounded-lg border border-line bg-sheet p-5 text-ink backdrop:bg-ink/40"
      onClose={(e) => {
        e.stopPropagation(); // 창 안에 연 창을 닫을 때 바깥 창까지 닫히지 않게 한다.
        onClose();
      }}
    >
      <div className="mb-4 flex items-center justify-between">
        <h2 id={id} className="text-xl font-bold">
          {title}
        </h2>
        <button type="button" className="btn" onClick={() => ref.current?.close()}>
          닫기
        </button>
      </div>
      {children}
    </dialog>
  );
}
