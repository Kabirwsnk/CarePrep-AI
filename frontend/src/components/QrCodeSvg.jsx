import { useMemo } from "react";
import { generateQrMatrix } from "../utils/qrCode";

const QrCodeSvg = ({ value, size = 192, label = "QR code" }) => {
  const matrix = useMemo(() => generateQrMatrix(value), [value]);

  if (!matrix) {
    return (
      <div className="p-4 rounded-xl bg-gray-100 text-xs text-gray-600 text-center">
        URL too long for compact QR — please share the copied link directly.
      </div>
    );
  }

  const quiet = 4;
  const count = matrix.length + quiet * 2;
  const rects = [];
  for (let r = 0; r < matrix.length; r++) {
    for (let c = 0; c < matrix[r].length; c++) {
      if (matrix[r][c]) {
        rects.push(<rect key={`${r}-${c}`} x={c + quiet} y={r + quiet} width={1} height={1} />);
      }
    }
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${count} ${count}`}
      role="img"
      aria-label={label}
      className="bg-white rounded-xl border border-gray-200 p-1"
      shapeRendering="crispEdges"
    >
      <rect width={count} height={count} fill="#ffffff" />
      <g fill="#023e8a">{rects}</g>
    </svg>
  );
};

export default QrCodeSvg;
