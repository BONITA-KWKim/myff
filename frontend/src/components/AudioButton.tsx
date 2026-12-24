/** 저장된 음성을 재생한다. 느리게 듣기는 재생 속도로 처리해 음성을 새로 만들지 않는다. */
export function play(url: string, rate = 1) {
  const audio = new Audio(url);
  audio.playbackRate = rate;
  // 브라우저가 자동 재생을 막으면 버튼으로 들을 수 있으므로 무시한다.
  audio.play().catch(() => {});
}

export default function AudioButton({ url, label }: { url: string | null; label: string }) {
  if (!url) return null;
  return (
    <span className="inline-flex gap-2">
      <button type="button" className="btn" onClick={() => play(url)}>
        {label} 듣기
      </button>
      <button
        type="button"
        className="btn"
        onClick={() => play(url, 0.7)}
        aria-label={`${label} 느리게 듣기`}
      >
        느리게
      </button>
    </span>
  );
}
