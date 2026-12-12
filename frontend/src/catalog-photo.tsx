const sheets = {
  core: ['FIELD-01', 'TRAVEL-01', 'FLASK-01', 'MUG-01', 'TOTE-01', 'JOURNAL-01'],
  'carry-a': ['SLING-01','DUFFEL-01','DAY-01','POUCH-01','SLEEVE-01','WALLET-01'],
  'carry-drink': ['CUBE-01','CROSS-01','BOTTLE-01','TUMBLER-01','CARAFE-01','CUP-01'],
  'drink-paper': ['TEA-01','ESPRESSO-01','JUG-01','COLD-01','SKETCH-01','PLANNER-01'],
  stationery: ['INDEX-01','PENCIL-01','PEN-01','PAD-01','FOLDER-01','MARK-01'],
  variants: ['FIELD-02','FLASK-02','MUG-02','JOURNAL-02'],
};

export function CatalogPhoto({ sku, name }: { sku: string; name: string }) {
  for (const [sheet, products] of Object.entries(sheets)) {
    const tile = products.indexOf(sku);
    if (tile >= 0) return <div className="catalog-photo" role="img" aria-label={name}
      style={{ backgroundImage: `url(/catalog/${sheet}.webp)`,
        backgroundPosition: `${(tile % 3) * 50}% ${Math.floor(tile / 3) * 100}%` }} />;
  }
  return null;
}
