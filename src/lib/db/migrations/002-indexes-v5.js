// Schema v5: Drop redundant single-column indexes superseded by composite
// (column, timestamp DESC) indexes declared in schema.js TABLES.
const migration002 = {
  version: 2,
  name: "composite-indexes-v5",
  up(db) {
    const redundantIndexes = [
      "idx_uh_provider",
      "idx_uh_model",
      "idx_uh_conn",
      "idx_rd_provider",
      "idx_rd_conn",
    ];
    for (const idx of redundantIndexes) {
      try {
        db.exec(`DROP INDEX IF EXISTS ${idx}`);
      } catch {
        /* ignore */
      }
    }
  },
};

export default migration002;
