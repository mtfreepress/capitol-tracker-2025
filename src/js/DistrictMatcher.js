import { getCorrespondingSenateDistrictNumber } from '../lib/utils';

const ARCGIS_BASE_URL = 'https://gisservice.mt.gov/arcgis/rest/services';
const GEOCODE_API_URL = `${ARCGIS_BASE_URL}/msdi_address_locator_geocode_v1/GeocodeServer/findAddressCandidates`;
const HOUSE_DISTRICT_API_URL = `${ARCGIS_BASE_URL}/msdi_administrative_boundaries_map_v1/MapServer/63/query`;
const MONTANA_SEARCH_EXTENT = JSON.stringify({
    xmin: -116.3,
    ymin: 44.1,
    xmax: -104.0,
    ymax: 49.3,
    spatialReference: { wkid: 4326 },
});

async function fetchArcGisJson(url, params) {
    const query = new URLSearchParams({ f: 'json', ...params });
    const response = await fetch(`${url}?${query}`);
    if (!response.ok) {
        throw new Error(`Montana GIS request failed with HTTP ${response.status}`);
    }
    const data = await response.json();
    if (data?.error) {
        throw new Error(data.error.message || 'Montana GIS returned an error');
    }
    return data;
}

export default class DistrictMatcher {
    async matchAddressToLawmakers(address, callback, fallback) {
        let place, hd;
        try {
            const geocode = await fetchArcGisJson(GEOCODE_API_URL, {
                SingleLine: address,
                outSR: '102100',
                sourceCountry: 'USA',
                searchExtent: MONTANA_SEARCH_EXTENT,
            });
            place = geocode?.candidates?.[0];
            if (!place?.location) return fallback();

            const { x, y } = place.location;
            const districts = await fetchArcGisJson(HOUSE_DISTRICT_API_URL, {
                returnGeometry: 'false',
                spatialRel: 'esriSpatialRelIntersects',
                geometry: JSON.stringify({ x, y, spatialReference: { wkid: 102100, latestWkid: 3857 } }),
                geometryType: 'esriGeometryPoint',
                inSR: '102100',
                outFields: 'District',
            });
            hd = Number(districts?.features?.[0]?.attributes?.District);
        } catch (error) {
            return fallback(error);
        }

        if (!Number.isInteger(hd) || hd < 1 || hd > 100) return fallback();
        const sd = getCorrespondingSenateDistrictNumber(String(hd));
        callback({
            hd: `HD ${hd}`,
            sd: `SD ${sd}`,
            location: place.address,
        });
    }
}
