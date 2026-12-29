/**
 * Recorded Purok & Sitio directory across all 31 barangays of Valencia City, Bukidnon.
 *
 * Source: Compiled city/barangay partial directory (Dec 29, 2026 — 31 PSGC barangays).
 * Note: Many barangays still have provisional (`?`) Sitio–Purok pairings or unnumbered
 * sitios pending official CPDO/Barangay confirmation. Names in this directory do NOT
 * fabricate GPS coordinates; GPS coordinates and verified auto-pins remain strictly in
 * `valenciaGeoCatalog.js` (`VERIFIED_VALENCIA_PLACES`).
 */

export const BARANGAY_PUROK_DIRECTORY = {
  Bagontaas: {
    puroks: ['1', '2', '3', '3A', '4', '4A', '4B', '5', '6', '7', '8', '10', '11', '11A', '12', '13', '14', '15', '16'],
    notes: { '4A': 'Cagaanan area', '5': 'Bliss Subdivision' },
    sitios: [
      { name: 'Patag', puroks: ['1', '2'], provisional: true },
      { name: 'Cagaanan', puroks: ['4A'] },
      { name: 'Bliss Subdivision', puroks: ['5'] },
      { name: 'GK Robinhood', puroks: [] },
      { name: 'Red Cross Village', puroks: [] },
    ],
  },
  Banlag: {
    puroks: ['1', '2', '3', '4', '5', '6'],
    notes: { '1': 'Banlag Proper' },
    sitios: [
      { name: 'Bantal', puroks: ['4'], provisional: true },
      { name: 'Buco', puroks: ['1', '5', '6'] },
      { name: 'Buco-Sinait', puroks: [] },
      { name: 'Buyog', puroks: ['2', '3'] },
      { name: 'Lower Cabulo-an', puroks: ['2'] },
      { name: 'Mansanto', puroks: ['1', '2'] },
      { name: 'Paluan', puroks: ['2'] },
      { name: 'Pantaron', puroks: ['4'] },
      { name: 'Sumpong', puroks: ['2'] },
    ],
  },
  Barobo: {
    puroks: ['1', '2', '3', '4', '5', '6', '7', '8', '10'],
    notes: {},
    sitios: [
      { name: 'Kibulawan', puroks: ['4'], provisional: true },
      { name: 'Litig', puroks: ['5'], provisional: true },
      { name: 'Petition', aliases: ['Petisyon'], puroks: ['3'], provisional: true },
      { name: 'Pag-Asa', puroks: [] },
    ],
  },
  Batangan: {
    puroks: ['1', '2', '3', '4', '4B', '6', '7', '8A', '9', '10', '11', '13', '14', '15', '16', '17', '18'],
    notes: { '1': 'Grand Meadows', '2': 'Laviña Village' },
    sitios: [
      { name: 'Guan', puroks: ['4'] },
      { name: 'Malabuaya', puroks: ['14', '13', '15', '16', '17', '18'], provisional: true },
      { name: 'Grand Meadows', puroks: ['1'] },
      { name: 'Laviña Village', aliases: ['Lavina Village'], puroks: ['2'] },
    ],
  },
  Catumbalon: {
    puroks: ['1', '2', '3', '4', '5', '6', '7'],
    notes: {},
    sitios: [],
  },
  Colonia: {
    puroks: ['1', '1A', '2', '2A', '2B', '3', '6', '6B', '7'],
    notes: {},
    sitios: [],
  },
  Concepcion: {
    puroks: ['1', '3', '4', '5', '9', '20'],
    notes: {},
    sitios: [
      { name: 'Santa Cruz', puroks: ['3'] },
      { name: 'Dampaan', puroks: [] },
      { name: 'Malantao', puroks: [] },
      { name: 'Sinalayan', puroks: [] },
      { name: 'Bulacao', puroks: [] },
      { name: 'Mahayahay', puroks: [] },
      { name: 'Manggahan', puroks: [] },
      { name: 'Karais', puroks: [] },
      { name: 'Bulao', puroks: [] },
      { name: 'Lawao', puroks: [] },
      { name: 'Cabayugan', puroks: [] },
    ],
  },
  'Dagat-Kidavao': {
    puroks: ['1', '3'],
    notes: {},
    namedPuroks: ['Janiuay', 'Logdeck', 'Maligaya', 'Pag-asa', 'Rang-ay', 'Sadiri'],
    sitios: [
      { name: 'Sinait', puroks: ['1', '3'] },
      { name: 'Janiuay', aliases: ['Janulay'], puroks: [], isNamedPurok: true },
      { name: 'Logdeck', puroks: [], isNamedPurok: true },
      { name: 'Maligaya', puroks: [], isNamedPurok: true },
      { name: 'Pag-asa', puroks: [], isNamedPurok: true },
      { name: 'Rang-ay', puroks: [], isNamedPurok: true },
      { name: 'Sadiri', puroks: [], isNamedPurok: true },
    ],
  },
  Guinoyuran: {
    puroks: ['1', '2', '3', '4', '5', '6', '7', '8'],
    notes: {},
    sitios: [
      { name: 'Magsal', puroks: [] },
      { name: 'Tambulan', puroks: [] },
      { name: 'Kibalaan', puroks: [] },
      { name: 'Kawasan', aliases: ['Cawasan'], puroks: ['4'] },
      { name: 'Acuba', puroks: [] },
      { name: 'Bagaobawan', aliases: ['Bagawbawan'], puroks: [] },
      { name: 'Banggay', puroks: [] },
      { name: 'Bantalayon', puroks: [] },
      { name: 'Cabanbanagan', puroks: [] },
      { name: 'Calupo', puroks: [] },
      { name: 'Consolacion', puroks: [] },
      { name: 'Inuralan', puroks: [] },
      { name: 'Lake Apo', puroks: [] },
      { name: 'Lungag', puroks: [] },
      { name: 'Sili', puroks: [] },
      { name: 'Sinulawan', puroks: [] },
      { name: 'Talapusan', puroks: [] },
      { name: 'Tambagan', puroks: [] },
      { name: 'Bagalbal', puroks: [] },
      { name: 'Lawa', puroks: [] },
    ],
  },
  Kahaponan: {
    puroks: ['2', '2A', '3A', '3B', '4A', '5', '5A', '5B', '6'],
    notes: { '6': 'Arfi' },
    sitios: [
      { name: 'Araneta', puroks: ['6'] },
      { name: 'Arfi', puroks: ['6'] },
      { name: 'San Roque', puroks: [] },
    ],
  },
  Laligan: {
    puroks: ['1', '2', '3', '4', '5', '6', '7', '8', '10', '11', '12', '13', '14', '15', '16', '17'],
    notes: {},
    sitios: [
      { name: 'Cabayugan', puroks: ['8'] },
      { name: 'Mariposa', puroks: ['13'], provisional: true },
      { name: 'Narulang', aliases: ['Nanulang'], puroks: ['10'] },
    ],
  },
  Lilingayon: {
    puroks: ['1', '1A', '2', '3', '9', '15', '17', '18', '20', '21'],
    notes: {
      '1': 'Upper Lilingayon',
      '1A': 'Rosemarc / Upper Lilingayon',
      '2': 'Upper Lilingayon',
      '9': 'Lower Lilingayon',
    },
    sitios: [
      { name: 'Cambangon', puroks: ['18', '17'] },
      { name: 'Kibalaug', puroks: ['21'] },
      { name: 'Tagalawa', aliases: ['Tagolawa'], puroks: ['20'] },
      { name: 'Tandakol', aliases: ['Tandacol'], puroks: ['15'] },
      { name: 'Alang-alang', puroks: [] },
      { name: 'Balangbangan', puroks: [] },
      { name: 'Collie', puroks: [] },
      { name: 'Linay', puroks: [] },
      { name: 'Balabag', puroks: [] },
      { name: 'Mampalanay', puroks: [] },
      { name: 'Tun-ogan', puroks: [] },
      { name: 'Rosemarc', aliases: ['Rosmarc'], puroks: ['1A'] },
      { name: 'Upper Lilingayon', puroks: ['1', '1A', '2'] },
      { name: 'Lower Lilingayon', puroks: ['9'] },
    ],
  },
  Lourdes: {
    puroks: ['1 Lower', '1 Upper', '2', '3', '4', '5', '6'],
    notes: { '1 Lower': 'Lower Lourdes', '1 Upper': 'Upper Lourdes' },
    sitios: [
      { name: 'Pelarcon', puroks: [] },
      { name: 'Lower Lourdes', puroks: ['1 Lower'] },
      { name: 'Upper Lourdes', puroks: ['1 Upper'] },
      { name: 'Olango', puroks: [] },
    ],
  },
  Lumbayao: {
    puroks: ['1', '2', '4', '5', '7', '8', '9', '10', '11', '12'],
    notes: {},
    sitios: [
      { name: 'Hangaron', puroks: ['10'] },
      { name: 'Lilo-an', aliases: ['Liloan'], puroks: ['2'], provisional: true },
      { name: 'Dalit', puroks: [] },
    ],
  },
  Lumbo: {
    puroks: ['1', '1A', '2', '2A', '2B', '3', '3A', '4', '5', '5A', '7', '7A', '8', '9A', '10', '13'],
    notes: {
      '1': 'Malipayon',
      '5': 'Malungtaron',
      '7A': 'Sinanlayan',
      '13': 'Sugarland / Paglaum',
    },
    sitios: [
      { name: 'Kawayanon', puroks: ['1', '1A', '2'], provisional: true },
      { name: 'Lilo-an', aliases: ['Liloan'], puroks: ['4'], provisional: true },
      { name: 'Pacangan', puroks: ['8'] },
      { name: 'Tagostos', puroks: [] },
      { name: 'Saging', puroks: [] },
      { name: 'Sinalayan', aliases: ['Sinanlayan'], puroks: ['7A'] },
      { name: 'Malipayon', puroks: ['1'] },
      { name: 'Malungtaron', puroks: ['5'] },
      { name: 'Sugarland', puroks: ['13'] },
      { name: 'Paglaum', puroks: ['13'] },
      { name: 'Edlimar', puroks: [] },
      { name: 'Valencia Estates', puroks: [] },
    ],
  },
  Lurugan: {
    puroks: ['1', '1A', '1B', '2', '3', '4', '5', '6', '9', '10', '12', '13'],
    notes: {},
    sitios: [
      { name: 'Mogingon', puroks: ['9'] },
      { name: 'Puerta', puroks: ['10'] },
      { name: 'Sungkilaban', puroks: ['12'] },
      { name: 'Visayas', puroks: ['12', '13'] },
      { name: 'Kilangi', aliases: ['Kilang'], puroks: [] },
      { name: 'New Visayas', puroks: [] },
      { name: 'Old Lurugan', puroks: [] },
      { name: 'Puerta-Langkanaw', puroks: [] },
      { name: 'Ulaligan', aliases: ['Olaligan'], puroks: [] },
    ],
  },
  Maapag: {
    puroks: ['1', '2', '3', '4', '5', '6', '7'],
    notes: {},
    sitios: [{ name: 'Kawayanon', puroks: [] }],
  },
  Mabuhay: {
    puroks: ['1', '2', '3', '4', '5', '6', '7', '8', '9'],
    notes: { '3': 'Tibao' },
    sitios: [
      { name: 'Tinago', puroks: [] },
      { name: 'Tibao', puroks: ['3'] },
    ],
  },
  Mailag: {
    puroks: ['1', '1A', '2', '3', '4', '4A', '5', '6', '7', '8', '8B', '9', '9A', '10', '11', '12'],
    notes: {},
    sitios: [
      { name: 'Dabong-Dabong', aliases: ['Dabongdabong'], puroks: ['7', '8', '8B', '9', '9A'], provisional: true },
    ],
  },
  'Mt. Nebo': {
    puroks: ['1', '2', '3', '4', '6', '7', '8', '11'],
    notes: { '1': 'Centro', '2': 'Handuman' },
    sitios: [
      { name: 'Centro', puroks: ['1'], provisional: true },
      { name: 'Handuman', puroks: ['2'], provisional: true },
      { name: 'Migtulod', puroks: [] },
      { name: 'Permalan II', puroks: [] },
      { name: 'Tamaing', puroks: [] },
      { name: 'Hillside', puroks: [] },
      { name: 'Mirasol', puroks: [] },
      { name: 'New Visayas', puroks: [] },
    ],
  },
  'Nabag-o': {
    puroks: ['1', '1A', '1B', '2', '3', '4', '4A', '5', '5A', '6', '7', '8'],
    notes: {},
    sitios: [{ name: 'Kibalaan', puroks: [] }],
  },
  Pinatilan: {
    puroks: ['1', '2', '3', '5', '7', '8', '9', '10', '11', '12'],
    notes: { '2': 'Nutriland' },
    sitios: [
      { name: 'Maluak', puroks: [] },
      { name: 'Nutriland', puroks: ['2'] },
    ],
  },
  Poblacion: {
    puroks: [
      '1', '2', '3', '3A', '3B', '4', '4A', '4B', '5', '6', '6A', '7', '8', '9',
      '10', '10A', '11', '11A', '12', '13', '13A', '14', '15', '16', '16A',
      '17', '17A', '17B', '17C', '17D', '18', '19', '20', '20A', '21',
    ],
    notes: {
      '6': 'Monteroyo',
      '10': 'Verano',
      '10A': "Lover's Lane",
      '13A': 'Juanilla Village',
      '16A': 'Bagonvilla Street',
      '17D': 'Sunkiss Village',
    },
    sitios: [
      { name: 'Cabanuangan', puroks: ['18'] },
      { name: 'Hagkol', puroks: ['3A', '13', '17', '17A', '17C'], provisional: true },
      { name: 'Hindangon', puroks: ['17'] },
      { name: 'Sta. Cruz', aliases: ['Santa Cruz'], puroks: ['4'] },
      { name: 'Monteroyo', puroks: ['6'] },
      { name: 'Verano', puroks: ['10'] },
      { name: "Lover's Lane", aliases: ['Lovers Lane'], puroks: ['10A'] },
      { name: 'Juanilla Village', puroks: ['13A'] },
      { name: 'Bagonvilla Street', puroks: ['16A'] },
      { name: 'Sunkiss Village', puroks: ['17D'] },
      { name: 'Jestra Hills', puroks: [] },
      { name: 'LF Dayyo Country Homes', puroks: [] },
      { name: 'VN Polinar Village', puroks: [] },
    ],
  },
  'San Carlos': {
    puroks: ['1', '2', '3', '3A', '4', '5', '6', '7', '8', '9', '10'],
    notes: {},
    sitios: [{ name: 'Basag', puroks: [] }],
  },
  'San Isidro': {
    puroks: ['1', '1A', '2', '3', '3A', '4', '4A', '5', '6', '7', '8'],
    notes: {},
    sitios: [],
  },
  Sinabuagan: {
    puroks: ['1', '2', '3', '4', '6', '8', '10'],
    notes: {},
    sitios: [{ name: 'Dumagook', aliases: ['Dumagoog'], puroks: ['8'] }],
  },
  Sinayawan: {
    puroks: ['1 Lower', '1 Upper', '2', '3', '3A', '3B', '4', '5', '6', '7 Lower', '7 Upper', '8', '9', '10', '11'],
    notes: {},
    sitios: [],
  },
  Sugod: {
    puroks: ['1', '2', '2A', '3', '3A', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13'],
    notes: {
      '1': 'Upper Sugod',
      '2': 'Lower Sugod',
      '3A': 'Upper Sugod',
      '6': 'Lower Sugod',
      '8': 'Upper Sugod',
      '10': 'Malingon, Lower Sugod',
      '11': 'Paglaum Village',
      '12': 'Golden Harvest Village',
      '13': 'Upper Sugod',
    },
    sitios: [
      { name: 'Kalimonda', puroks: ['5'] },
      { name: 'Malingon', puroks: ['10'] },
      { name: 'Paglaum Village', puroks: ['11'] },
      { name: 'Golden Harvest Village', puroks: ['12'] },
      { name: 'Upper Sugod', puroks: ['1', '3A', '8', '13'] },
      { name: 'Lower Sugod', puroks: ['2', '6', '10'] },
    ],
  },
  Tongantongan: {
    puroks: ['1', '2', '3', '5', '6', '7', '8', '9', '10', '11', '12'],
    notes: { '6': 'Sto. Niño', '8': 'Lopez' },
    sitios: [
      { name: 'San Vicente', puroks: ['5'], provisional: true },
      { name: 'Villa', puroks: [] },
      { name: 'Nagubaan', puroks: [] },
      { name: 'Sto. Niño', aliases: ['Santo Nino', 'Sto Nino'], puroks: ['6'] },
      { name: 'Lopez', puroks: ['8'] },
    ],
  },
  Tugaya: {
    puroks: ['1', '2', '3', '4', '5', '6'],
    notes: {},
    sitios: [
      { name: 'Migtugwan', aliases: ['Migtukwan'], puroks: [] },
      { name: 'Tubuhon', puroks: [] },
      { name: 'Olaligan', aliases: ['Ulaligan'], puroks: [] },
      { name: 'Katipunan', puroks: [] },
    ],
  },
  Vintar: {
    puroks: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11'],
    notes: { '10': 'Sambag' },
    sitios: [
      { name: 'Cogon', puroks: ['8'] },
      { name: 'Turod', puroks: ['8'] },
      { name: 'Sambag', puroks: ['10'] },
    ],
  },
}

/** Builds clean selectable Purok and Sitio entries for any of the 31 Valencia City barangays. */
export function getBarangayDirectoryOptions(barangayName) {
  const entry = BARANGAY_PUROK_DIRECTORY[barangayName]
  if (!entry) return { puroks: [], sitios: [], totalCount: 0 }

  const puroks = (entry.puroks || []).map((num) => {
    const note = entry.notes?.[num]
    return {
      kind: 'purok',
      label: `Purok ${num}`,
      displayLabel: note ? `Purok ${num} · ${note}` : `Purok ${num}`,
      number: num,
      note: note || '',
      aliases: [],
    }
  })

  const sitios = (entry.sitios || []).map((sitio) => {
    const label = sitio.isNamedPurok
      ? `Purok ${sitio.name}`
      : /^(?:upper|lower|old|new)\b|village|homes|estates|subdivision|lane|street|hills/i.test(sitio.name)
        ? sitio.name
        : `Sitio ${sitio.name}`
    const hint = sitio.puroks?.length
      ? `Purok ${sitio.puroks.join(', ')}${sitio.provisional ? '?' : ''}`
      : ''
    return {
      kind: 'sitio',
      name: sitio.name,
      label,
      displayLabel: hint ? `${label} · ${hint}` : label,
      puroks: sitio.puroks || [],
      aliases: sitio.aliases || [],
      provisional: Boolean(sitio.provisional),
    }
  })

  return {
    puroks,
    sitios,
    totalCount: puroks.length + sitios.length,
  }
}
