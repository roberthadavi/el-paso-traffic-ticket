// Site photos: dimensions + ImageObject schema (geo-located to the office). Metadata text lives in src/data/photos.json
// and is also embedded in each JPEG's EXIF/XMP by scripts/photo-meta.py.
import { SITE } from '../data/site';
import META from '../data/photos.json';

const PORTRAIT = new Set(['staff-lobby-sign-portrait.jpg', 'staff-one-lobby-standing.jpg', 'staff-three-entrance-portrait.jpg', 'the-mission-building-directory-vista-del-sol.jpg']);

const STOCK_DIMS: Record<string, { width: number; height: number }> = { 'traffic-warrant-arrest-handcuffs-el-paso.jpg': { width: 1800, height: 1202 }, 'police-arrest-traffic-stop-warrant-el-paso.jpg': { width: 1800, height: 1200 } };

export function photoDims(src: string): { width: number; height: number } {
  const name = src.split('/').pop() || '';
  if (STOCK_DIMS[name]) return STOCK_DIMS[name];
  const m = (META as Record<string, { width?: number; height?: number }>)[name];
  if (m?.width && m?.height) return { width: m.width, height: m.height };
  return PORTRAIT.has(name) ? { width: 1018, height: 1800 } : { width: 1800, height: 1018 };
}

export const PLACE = {
  '@type': 'Place',
  name: 'El Paso Traffic Ticket Firm — The Mission office',
  address: { '@type': 'PostalAddress', streetAddress: SITE.address.street, addressLocality: SITE.address.city, addressRegion: SITE.address.state, postalCode: SITE.address.zip, addressCountry: 'US' },
  geo: { '@type': 'GeoCoordinates', latitude: SITE.geo.lat, longitude: SITE.geo.lng },
};

/** schema.org ImageObject for a site photo; `alt` is the page-specific caption, falls back to the file's description. */
export function imageObject(src: string, alt?: string) {
  const name = src.split('/').pop() || '';
  const m = (META as Record<string, { title: string; description: string; stock?: boolean; lat?: number; lng?: number; location?: string }>)[name];
  const stock = !!m?.stock;
  const place = m?.lat && m?.lng
    ? { '@type': 'Place', name: m.location || 'El Paso, TX', address: { '@type': 'PostalAddress', addressLocality: 'El Paso', addressRegion: 'TX', addressCountry: 'US' }, geo: { '@type': 'GeoCoordinates', latitude: m.lat, longitude: m.lng } }
    : PLACE;
  const { width, height } = photoDims(src);
  return {
    '@type': 'ImageObject',
    '@id': `${SITE.url}${src}#image`,
    contentUrl: `${SITE.url}${src}`,
    url: `${SITE.url}${src}`,
    name: m?.title || alt,
    caption: alt || m?.description,
    description: m?.description || alt,
    width, height,
    encodingFormat: 'image/jpeg',
    representativeOfPage: false,
    ...(stock
      ? { creditText: 'Licensed stock photo' }
      : {
          contentLocation: place,
          creditText: 'El Paso Traffic Ticket Firm',
          creator: { '@type': 'Organization', name: SITE.legalName },
          copyrightNotice: '© El Paso Traffic Ticket Firm',
          copyrightHolder: { '@id': `${SITE.url}/#organization` },
          license: `${SITE.url}/terms-of-use/`,
          acquireLicensePage: `${SITE.url}/contact-us/`,
        }),
  };
}
