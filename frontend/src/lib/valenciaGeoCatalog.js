/**
 * Verified geographical catalog for Valencia City, Bukidnon.
 *
 * Coordinates, boundary polygons, and sub-barangay places (puroks, sitii, hamlets, villages)
 * come from OpenStreetMap Overpass & Nominatim records inside Valencia City (`relation 13437285`),
 * aligned with the 31 official PSGC barangays (`1001321000`). Unmapped rural puroks are NOT
 * guessed or fabricated here; callers must require manual user confirmation when a coordinate
 * does not fall within a verified place radius.
 */

// Official OSM Valencia City center node (`319528329`).
export const VALENCIA_CENTER = [7.906501, 125.094043]

export const VALENCIA_VIEWBOX = '124.84,8.05,125.30,7.77'
export const VALENCIA_MIN_LAT = 7.77
export const VALENCIA_MAX_LAT = 8.05
export const VALENCIA_MIN_LNG = 124.84
export const VALENCIA_MAX_LNG = 125.30

// Distance gates to prevent assigning neighboring puroks from coarse GPS or Nominatim nearest-road hits.
export const VERIFIED_PLACE_RADIUS_METERS = 450
export const MAX_PUROK_GPS_ACCURACY_METERS = 150

// All 31 official PSGC barangays of Valencia City, Bukidnon with verified OSM coordinates.
export const VERIFIED_VALENCIA_BARANGAYS = [
  { name: 'Poblacion', psgc: '1001321024', lat: 7.911124, lng: 125.093367, households: 8420 },
  { name: 'Bagontaas', psgc: '1001321001', lat: 7.949374, lng: 125.107605, households: 3100 },
  { name: 'Banlag', psgc: '1001321002', lat: 7.833006, lng: 125.169811, households: 0 },
  { name: 'Barobo', psgc: '1001321003', lat: 7.904772, lng: 125.033637, households: 1400 },
  { name: 'Batangan', psgc: '1001321004', lat: 7.904547, lng: 125.119879, households: 2850 },
  { name: 'Catumbalon', psgc: '1001321005', lat: 7.848381, lng: 125.102474, households: 2100 },
  { name: 'Colonia', psgc: '1001321006', lat: 7.985288, lng: 125.136268, households: 1950 },
  { name: 'Concepcion', psgc: '1001321007', lat: 7.882618, lng: 125.221575, households: 1800 },
  { name: 'Dagat-Kidavao', psgc: '1001321008', lat: 7.825808, lng: 125.132091, households: 1650 },
  { name: 'Guinoyuran', psgc: '1001321010', lat: 7.895450, lng: 125.003970, households: 2900 },
  { name: 'Kahaponan', psgc: '1001321011', lat: 7.939450, lng: 125.159082, households: 2400 },
  { name: 'Laligan', psgc: '1001321012', lat: 7.883256, lng: 125.184574, households: 2200 },
  { name: 'Lilingayon', psgc: '1001321013', lat: 7.992842, lng: 124.971408, households: 2450 },
  { name: 'Lourdes', psgc: '1001321014', lat: 7.895684, lng: 124.951498, households: 3600 },
  { name: 'Lumbayao', psgc: '1001321015', lat: 7.946380, lng: 125.245028, households: 3100 },
  { name: 'Lumbo', psgc: '1001321016', lat: 7.893777, lng: 125.075247, households: 1800 },
  { name: 'Lurugan', psgc: '1001321017', lat: 7.966791, lng: 125.047102, households: 1050 },
  { name: 'Maapag', psgc: '1001321018', lat: 7.862298, lng: 125.110052, households: 0 },
  { name: 'Mabuhay', psgc: '1001321019', lat: 7.842819, lng: 125.136832, households: 1350 },
  { name: 'Mailag', psgc: '1001321020', lat: 7.971475, lng: 125.138172, households: 2750 },
  { name: 'Mt. Nebo', psgc: '1001321021', lat: 7.971863, lng: 124.987496, households: 750 },
  { name: 'Nabag-o', psgc: '1001321022', lat: 7.963262, lng: 125.157710, households: 0 },
  { name: 'Pinatilan', psgc: '1001321023', lat: 7.883617, lng: 125.111403, households: 2100 },
  { name: 'San Carlos', psgc: '1001321025', lat: 7.960353, lng: 125.073471, households: 2300 },
  { name: 'San Isidro', psgc: '1001321026', lat: 7.965281, lng: 125.191580, households: 1600 },
  { name: 'Sinabuagan', psgc: '1001321028', lat: 7.943388, lng: 125.217587, households: 0 },
  { name: 'Sinayawan', psgc: '1001321029', lat: 7.870194, lng: 125.143719, households: 1250 },
  { name: 'Sugod', psgc: '1001321030', lat: 7.941702, lng: 125.120813, households: 3200 },
  { name: 'Tongantongan', psgc: '1001321033', lat: 7.908920, lng: 125.165361, households: 2950 },
  { name: 'Tugaya', psgc: '1001321034', lat: 7.914583, lng: 125.017411, households: 1300 },
  { name: 'Vintar', psgc: '1001321035', lat: 7.944263, lng: 125.175980, households: 850 },
]

// Verified OSM `admin_level=10` outer polygon rings currently mapped in OpenStreetMap for Valencia City.
export const VERIFIED_BARANGAY_BOUNDARIES = [
  {
    barangay: 'Tugaya',
    ring: [
      [7.93655, 124.9968],
      [7.93659, 124.99739],
      [7.93761, 125.01286],
      [7.93771, 125.03284],
      [7.93403, 125.03257],
      [7.92276, 125.03236],
      [7.91509, 125.02427],
      [7.90871, 125.02242],
      [7.90525, 125.02141],
      [7.90129, 125.02166],
      [7.90145, 125.01708],
      [7.90107, 125.00978],
      [7.90326, 125.00911],
      [7.92164, 124.99612],
      [7.93655, 124.9968],
    ],
  },
  {
    barangay: 'Guinoyuran',
    ring: [
      [7.90145, 125.01708],
      [7.94109, 124.85669],
      [7.93828, 124.8553],
      [7.93633, 124.85779],
      [7.93232, 124.85876],
      [7.9298, 124.86039],
      [7.9262, 124.86187],
      [7.92381, 124.86332],
      [7.92139, 124.94943],
      [7.91791, 124.95307],
      [7.91472, 124.95306],
      [7.91208, 124.95441],
      [7.91327, 124.95759],
      [7.91003, 124.95762],
      [7.90841, 124.96057],
      [7.90526, 124.96125],
      [7.9033, 124.9623],
      [7.89937, 124.9637],
      [7.89752, 124.96559],
      [7.89517, 124.9679],
      [7.89279, 124.9677],
      [7.89091, 124.96799],
      [7.88729, 124.96862],
      [7.88487, 124.96858],
      [7.88269, 124.96889],
      [7.88076, 124.97056],
      [7.87388, 124.98787],
      [7.87251, 125.01896],
      [7.90145, 125.01708],
    ],
  },
  {
    barangay: 'Mt. Nebo',
    ring: [
      [7.95602, 124.85798],
      [7.94888, 124.97648],
      [7.96397, 124.9954],
      [7.97731, 125.00057],
      [7.9772, 124.94623],
      [7.99178, 124.88594],
      [7.9656, 124.87938],
      [7.95602, 124.85798],
    ],
  },
]

// Verified OSM sub-barangay nodes (hamlets, puroks, villages) inside Valencia City.
export const VERIFIED_VALENCIA_PLACES = [
  // Guinoyuran
  { name: 'Magsal', label: 'Purok Magsal', barangay: 'Guinoyuran', lat: 7.927729, lng: 124.956554 },
  { name: 'Tambulan', label: 'Tambulan', barangay: 'Guinoyuran', lat: 7.908883, lng: 124.964295 },
  { name: 'Kibalaan', label: 'Kibalaan', barangay: 'Guinoyuran', lat: 7.897959, lng: 124.985180 },
  { name: 'Bagawbawan', aliases: ['Bagaobawan'], label: 'Sitio Bagaobawan', barangay: 'Guinoyuran', lat: 7.929288, lng: 124.973547 },
  { name: 'Cabanbanagan', label: 'Sitio Cabanbanagan', barangay: 'Guinoyuran', lat: 7.875933, lng: 125.033469 },

  // Bagontaas
  { name: 'GK Robinhood', label: 'GK Robinhood', barangay: 'Bagontaas', lat: 7.953874, lng: 125.098418 },
  { name: 'Patag', label: 'Patag', barangay: 'Bagontaas', lat: 7.958397, lng: 125.110253 },
  { name: 'Purok 2', label: 'Purok 2', barangay: 'Bagontaas', lat: 7.957197, lng: 125.108399 },
  { name: 'Purok 6', label: 'Purok 6', barangay: 'Bagontaas', lat: 7.947759, lng: 125.102670 },
  { name: 'Purok 7', label: 'Purok 7', barangay: 'Bagontaas', lat: 7.946452, lng: 125.101222 },
  { name: 'Purok 11-A', label: 'Purok 11-A', barangay: 'Bagontaas', lat: 7.959783, lng: 125.114637 },
  { name: 'Purok 15', label: 'Purok 15', barangay: 'Bagontaas', lat: 7.932211, lng: 125.098304 },
  { name: 'Red Cross Village', label: 'Red Cross Village', barangay: 'Bagontaas', lat: 7.960786, lng: 125.113643 },

  // Banlag
  { name: 'Buyog', label: 'Buyog', barangay: 'Banlag', lat: 7.847428, lng: 125.174394 },
  { name: 'Bantal', label: 'Bantal', barangay: 'Banlag', lat: 7.818061, lng: 125.158938 },
  { name: 'Buco-Sinait', label: 'Buco-Sinait', barangay: 'Banlag', lat: 7.798196, lng: 125.184102 },
  { name: 'Sumpong', label: 'Sumpong', barangay: 'Banlag', lat: 7.834188, lng: 125.198956 },

  // Barobo
  { name: 'Litig', label: 'Litig', barangay: 'Barobo', lat: 7.896407, lng: 125.047781 },

  // Batangan
  { name: 'Purok 2', label: 'Purok 2', barangay: 'Batangan', lat: 7.903856, lng: 125.119252 },

  // Catumbalon
  { name: 'Purok 7', label: 'Purok 7', barangay: 'Catumbalon', lat: 7.855186, lng: 125.093995 },

  // Concepcion
  { name: 'Bulacao', label: 'Bulacao', barangay: 'Concepcion', lat: 7.867147, lng: 125.240951 },
  { name: 'Mahayahay', label: 'Mahayahay', barangay: 'Concepcion', lat: 7.914035, lng: 125.230802 },
  { name: 'Cabayugan', label: 'Cabayugan', barangay: 'Concepcion', lat: 7.869081, lng: 125.203345 },

  // Dagat-Kidavao
  { name: 'Janiuay', label: 'Janiuay', barangay: 'Dagat-Kidavao', lat: 7.818624, lng: 125.130215 },
  { name: 'Logdeck', label: 'Purok Logdeck', barangay: 'Dagat-Kidavao', lat: 7.804345, lng: 125.146294 },
  { name: 'Maligaya', label: 'Maligaya', barangay: 'Dagat-Kidavao', lat: 7.8122, lng: 125.128338 },
  { name: 'Pag-asa', label: 'Pag-asa', barangay: 'Dagat-Kidavao', lat: 7.824156, lng: 125.13781 },
  { name: 'Rang-ay', label: 'Rang-ay', barangay: 'Dagat-Kidavao', lat: 7.833993, lng: 125.134017 },

  // Kahaponan
  { name: 'Araneta', label: 'Sitio Araneta', barangay: 'Kahaponan', lat: 7.917040, lng: 125.152445 },
  { name: 'Arfi', label: 'Arfi', barangay: 'Kahaponan', lat: 7.918201, lng: 125.151614 },
  { name: 'Purok 3-B', label: 'Purok 3-B', barangay: 'Kahaponan', lat: 7.939978, lng: 125.158406 },

  // Lilingayon
  { name: 'Purok 2', label: 'Purok 2', barangay: 'Lilingayon', lat: 7.994242, lng: 124.968579 },
  { name: 'Cambangon', label: 'Cambangon', barangay: 'Lilingayon', lat: 7.994653, lng: 124.913247 },
  { name: 'Lower Lilingayon', label: 'Lower Lilingayon', barangay: 'Lilingayon', lat: 7.988201, lng: 124.988191 },
  { name: 'Tagalawa', aliases: ['Tagolawa'], label: 'Tagalawa', barangay: 'Lilingayon', lat: 8.000645, lng: 124.905544 },
  { name: 'Tandacol', aliases: ['Tandakol'], label: 'Tandacol', barangay: 'Lilingayon', lat: 7.97815, lng: 124.932433 },

  // Lourdes
  { name: 'Purok 1', label: 'Purok 1', barangay: 'Lourdes', lat: 7.895169, lng: 124.951587 },
  { name: 'Purok 2', label: 'Purok 2', barangay: 'Lourdes', lat: 7.893032, lng: 124.965261 },
  { name: 'Purok 4', label: 'Purok 4', barangay: 'Lourdes', lat: 7.885269, lng: 124.942829 },
  { name: 'Lower Lourdes', label: 'Lower Lourdes', barangay: 'Lourdes', lat: 7.89362, lng: 124.950099 },
  { name: 'Olango', label: 'Olango', barangay: 'Lourdes', lat: 7.921608, lng: 124.945112 },

  // Lumbayao
  { name: 'Dalit', label: 'Dalit', barangay: 'Lumbayao', lat: 7.955, lng: 125.260144 },

  // Lumbo
  { name: 'Purok 3', label: 'Purok 3', barangay: 'Lumbo', lat: 7.895503, lng: 125.075532 },
  { name: 'Edlimar', label: 'Edlimar', barangay: 'Lumbo', lat: 7.891124, lng: 125.07158 },
  { name: 'Liloan', aliases: ['Lilo-an'], label: 'Liloan', barangay: 'Lumbo', lat: 7.882584, lng: 125.087748 },
  { name: 'Sinalayan', aliases: ['Sinanlayan'], label: 'Sinalayan', barangay: 'Lumbo', lat: 7.846219, lng: 125.07868 },
  { name: 'Sugarland', label: 'Sugarland', barangay: 'Lumbo', lat: 7.888996, lng: 125.081715 },
  { name: 'Valencia Estates', label: 'Valencia Estates', barangay: 'Lumbo', lat: 7.889354, lng: 125.071008 },

  // Lurugan
  { name: 'Puerta', label: 'Puerta', barangay: 'Lurugan', lat: 7.985543, lng: 125.035151 },
  { name: 'Ulaligan', aliases: ['Olaligan'], label: 'Ulaligan', barangay: 'Lurugan', lat: 7.938491, lng: 125.001306 },
  { name: 'Kilangi', aliases: ['Kilang'], label: 'Kilangi', barangay: 'Lurugan', lat: 7.960006, lng: 125.026301 },

  // Mailag
  { name: 'Dabongdabong', aliases: ['Dabong-Dabong', 'Dabong Dabong'], label: 'Dabongdabong', barangay: 'Mailag', lat: 7.972586, lng: 125.116331 },
  { name: 'Purok 9', label: 'Purok 9', barangay: 'Mailag', lat: 7.965377, lng: 125.112769 },

  // Mt. Nebo
  { name: 'Migtulod', label: 'Migtulod', barangay: 'Mt. Nebo', lat: 7.949199, lng: 124.961629 },
  { name: 'New Visayas', label: 'New Visayas', barangay: 'Mt. Nebo', lat: 7.940218, lng: 124.981182 },

  // Pinatilan
  { name: 'Purok 9', label: 'Purok 9', barangay: 'Pinatilan', lat: 7.882841, lng: 125.111261 },

  // Poblacion
  { name: 'Cabanuangan', aliases: ['Sitio Cabanuangan'], label: 'Cabanuangan', barangay: 'Poblacion', lat: 7.919722, lng: 125.071772 },
  { name: 'Hagkol', label: 'Hagkol', barangay: 'Poblacion', lat: 7.923556, lng: 125.094266 },
  { name: 'Jestra Hills', label: 'Jestra Hills', barangay: 'Poblacion', lat: 7.908335, lng: 125.083011 },
  { name: 'Laviña Village', label: 'Laviña Village', barangay: 'Poblacion', lat: 7.904571, lng: 125.099156 },
  { name: 'LF Dayyo Country Homes', label: 'LF Dayyo Country Homes', barangay: 'Poblacion', lat: 7.915394, lng: 125.087835 },
  { name: 'Grand Meadows', label: 'Grand Meadows', barangay: 'Poblacion', lat: 7.900354, lng: 125.105237 },
  { name: 'Purok 11', label: 'Purok 11', barangay: 'Poblacion', lat: 7.907573, lng: 125.095089 },
  { name: 'Purok 21', label: 'Purok 21', barangay: 'Poblacion', lat: 7.905067, lng: 125.082601 },
  { name: 'Sunkiss Village', label: 'Sunkiss Village', barangay: 'Poblacion', lat: 7.931712, lng: 125.095541 },
  { name: 'VN Polinar Village', label: 'VN Polinar Village', barangay: 'Poblacion', lat: 7.926284, lng: 125.094163 },

  // Sinayawan
  { name: 'Purok 3', label: 'Purok 3', barangay: 'Sinayawan', lat: 7.87075, lng: 125.14378 },
  { name: 'Purok 5', label: 'Purok 5', barangay: 'Sinayawan', lat: 7.872602, lng: 125.143888 },
  { name: 'Purok 8', label: 'Purok 8', barangay: 'Sinayawan', lat: 7.880992, lng: 125.143933 },

  // Tongantongan
  { name: 'Purok 1', label: 'Purok 1', barangay: 'Tongantongan', lat: 7.908573, lng: 125.164322 },
  { name: 'San Vicente', label: 'San Vicente', barangay: 'Tongantongan', lat: 7.914249, lng: 125.189193 },

  // Tugaya
  { name: 'Migtukwan', aliases: ['Migtugwan'], label: 'Migtukwan', barangay: 'Tugaya', lat: 7.916514, lng: 125.001774 },
]

// Alternate spellings returned by OSM Nominatim or legacy portal records.
export const BARANGAY_NAME_ALIASES = {
  guinyoran: 'Guinoyuran',
  guinuyoran: 'Guinoyuran',
  guinuyuran: 'Guinoyuran',
  ginoyuran: 'Guinoyuran',
  lurogan: 'Lurugan',
  mountnebo: 'Mt. Nebo',
  mtnebo: 'Mt. Nebo',
  bagontapay: 'Bagontaas',
  bagontaas: 'Bagontaas',
  kidavao: 'Dagat-Kidavao',
  dagatkidavao: 'Dagat-Kidavao',
  nabago: 'Nabag-o',
  tongantongan: 'Tongantongan',
  valencia: 'Poblacion',
  valenciapoblacion: 'Poblacion',
}

/** Equirectangular meter approximation accurate within single-city distances. */
export function distanceMetersBetween(lat1, lng1, lat2, lng2) {
  const meanLatRad = ((Number(lat1) + Number(lat2)) * Math.PI) / 360
  const metersPerLat = 111132
  const metersPerLng = 111320 * Math.cos(meanLatRad)
  const dy = (Number(lat2) - Number(lat1)) * metersPerLat
  const dx = (Number(lng2) - Number(lng1)) * metersPerLng
  return Math.hypot(dx, dy)
}

/** Ray-casting point-in-polygon test against `[lat, lng]` outer boundary rings. */
export function isPointInPolygon(lat, lng, ring = []) {
  if (!Array.isArray(ring) || ring.length < 3) return false
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0]
    const yi = ring[i][1]
    const xj = ring[j][0]
    const yj = ring[j][1]
    const intersect =
      yi > lng !== yj > lng && lat < ((xj - xi) * (lng - yi)) / (yj - yi || 1e-12) + xi
    if (intersect) inside = !inside
  }
  return inside
}
