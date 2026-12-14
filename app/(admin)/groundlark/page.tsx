export const metadata = { title: 'Groundlark · BIDMAN' };

/** Groundlark tender and planning opportunities, inside BIDMAN. Updated by Groundlark's daily refresh. */
export default function GroundlarkPage() {
  return (
    <div className="gl-wrap">
      <iframe
        className="gl-frame"
        src="/api/groundlark"
        title="Groundlark opportunities"
        sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-downloads"
      />
    </div>
  );
}
