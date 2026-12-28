import { previewApi } from "@/lib/preview-api";

type PieceColor = "w" | "b";

/** Rendered from the Blender set in `art/build_pieces.py`. */
export function ChessPiece({
  type,
  color,
  className,
}: {
  type: string;
  color: PieceColor;
  className?: string;
}) {
  return (
    <span className={className ?? "block h-full w-full"}>
      <img
        src={previewApi(`/pieces/${color}${type}.webp`)}
        alt=""
        width={320}
        height={320}
        draggable={false}
        className="piece-shadow pointer-events-none h-full w-full object-contain select-none"
      />
    </span>
  );
}
