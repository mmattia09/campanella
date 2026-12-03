/** The app mark: a white bell on a burnt-orange tile. Shared by every icon. */
export function IconArt({ size, rounded = true }: { size: number; rounded?: boolean }) {
  const s = size;
  return (
    <div
      style={{
        width: s,
        height: s,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#c2410c",
        borderRadius: rounded ? s * 0.22 : 0,
      }}
    >
      <svg width={s * 0.62} height={s * 0.62} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        <path d="M3.26 15.33A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.67C19.41 13.96 18 12.5 18 8A6 6 0 0 0 6 8c0 4.5-1.41 5.96-2.74 7.33" />
      </svg>
    </div>
  );
}
