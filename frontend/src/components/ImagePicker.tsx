import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { api, type Schemas } from "../api/client";
import { fit } from "../image";

/** 바깥 화면이 useIsMutating으로 저장 중인 이미지를 기다릴 때 쓴다. */
export const IMAGE_SAVE_KEY = ["image-save"];

export default function ImagePicker({
  value,
  onChange,
  query,
}: {
  value: Schemas["ImageOut"] | null;
  onChange: (image: Schemas["ImageOut"] | null) => void;
  query: string;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const q = (typed ?? query).trim();

  const search = useMutation({
    mutationFn: (term: string) =>
      api<Schemas["ImageCandidate"][]>(`/images/search?q=${encodeURIComponent(term)}`),
  });
  const save = useMutation({
    mutationKey: IMAGE_SAVE_KEY,
    mutationFn: async (source: File | Schemas["ImageCandidate"]) => {
      if (!(source instanceof File)) {
        return api<Schemas["ImageOut"]>("/images/pexels", { method: "POST", body: source });
      }
      const body = new FormData();
      // 줄인 사진은 Blob이라 파일 이름을 따로 준다.
      body.append("file", await fit(source), source.name);
      return api<Schemas["ImageOut"]>("/images", { method: "POST", body });
    },
    onSuccess: onChange,
  });

  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="mb-1.5">이미지</legend>

      {value && (
        <div className="flex flex-col items-start gap-2">
          {/* 파일 저장소가 멈춘 동안에는 주소가 비어 온다. */}
          {value.url ? (
            <img src={value.url} alt="저장될 이미지" className="max-h-80 max-w-full rounded-md" />
          ) : (
            <p className="text-sm text-muted">
              이미지를 지금 불러올 수 없습니다. 저장해도 그대로 남습니다.
            </p>
          )}
          <button type="button" className="btn" onClick={() => onChange(null)}>
            이미지 빼기
          </button>
        </div>
      )}

      <label className="flex flex-col gap-1.5">
        이미지 검색어
        <input
          className="field"
          value={typed ?? query}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault();
            if (q) search.mutate(q);
          }}
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="btn"
          disabled={!q || search.isPending}
          onClick={() => search.mutate(q)}
        >
          사진 찾기
        </button>
        {q && (
          <a
            className="inline-flex min-h-11 items-center underline"
            href={`https://www.google.com/search?tbm=isch&q=${encodeURIComponent(q)}`}
            target="_blank"
            rel="noreferrer"
          >
            Google 이미지에서 찾기
          </a>
        )}
      </div>

      <p role="status" className="text-sm text-muted">
        {search.isPending && "사진을 찾는 중…"}
        {search.data?.length === 0 && "찾은 사진이 없습니다."}
        {save.isPending && "이미지를 저장하는 중…"}
      </p>
      {search.isError && (
        <p role="alert" className="text-sm text-wrong">
          {search.error.message}
        </p>
      )}
      {!!search.data?.length && (
        <>
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {search.data.map((candidate) => (
              <li key={candidate.source_url}>
                <button
                  type="button"
                  className="block w-full cursor-pointer disabled:opacity-50"
                  disabled={save.isPending}
                  onClick={() => save.mutate(candidate)}
                  title={candidate.attribution}
                >
                  <img
                    src={candidate.source_url}
                    alt={`${candidate.attribution} 사진 고르기`}
                    loading="lazy"
                    className="aspect-square w-full rounded-md object-cover"
                  />
                </button>
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted">사진 제공: Pexels</p>
        </>
      )}

      <label className="flex flex-col gap-1.5">
        내 파일 올리기 (JPEG·PNG·WebP·HEIC)
        <input
          className="field"
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,.heic"
          disabled={save.isPending}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) save.mutate(file);
          }}
        />
      </label>
      {save.isError && (
        <p role="alert" className="text-sm text-wrong">
          {save.error?.message}
        </p>
      )}
    </fieldset>
  );
}
