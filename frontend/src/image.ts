// Vercel은 4.5MB가 넘는 요청을 앱에 닿기 전에 막는다. 서버의 MAX_UPLOAD와 같은 값.
export const MAX_BYTES = 4 * 1024 * 1024;
// 서버는 640px만 남기므로 이 정도면 넉넉하다.
const MAX_SIDE = 1600;

const FAILED =
  "이 브라우저에서는 4MB가 넘는 이 사진을 줄일 수 없습니다. JPEG로 바꾸거나 더 작은 사진을 골라 주세요.";

export async function fit(file: File): Promise<Blob> {
  if (file.size <= MAX_BYTES) return file;
  // Chrome은 HEIC를 풀지 못한다.
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error(FAILED);
  });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d")!;
  // JPEG에는 투명이 없어, 칠하지 않으면 투명한 곳이 검게 된다.
  context.fillStyle = "white";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.9));
  if (!blob) throw new Error(FAILED);
  return blob;
}
