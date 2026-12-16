/** ?ok= / ?e= xabarlarini ko'rsatish */
export default function Flash({ sp }: { sp: { ok?: string; e?: string } }) {
  if (sp.e) return <div className="err">{sp.e}</div>;
  if (sp.ok) return <div className="ok">{sp.ok}</div>;
  return null;
}
