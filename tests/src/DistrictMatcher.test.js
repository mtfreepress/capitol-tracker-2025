import { afterEach, expect, it, vi } from 'vitest';
import DistrictMatcher from '../../src/js/DistrictMatcher';

const address = '1301 E 6th Ave, Helena';
const place = { address: '1301 East 6th Avenue, Helena, MT, 59601', location: { x: -12450000, y: 5870000 } };

afterEach(() => vi.unstubAllGlobals());

it.each([81, '82'])('matches House district %s and derives the Senate district', async district => {
    const request = vi.fn()
        .mockResolvedValueOnce(Response.json({ candidates: [place] }))
        .mockResolvedValueOnce(Response.json({ features: [{ attributes: { District: district } }] }));
    vi.stubGlobal('fetch', request);
    const success = vi.fn();
    const failure = vi.fn();

    await new DistrictMatcher().matchAddressToLawmakers(address, success, failure);

    expect(request).toHaveBeenCalledTimes(2);
    const [geocode, house] = request.mock.calls.map(([url]) => new URL(url));
    expect(geocode.origin).toBe('https://gisservice.mt.gov');
    expect(geocode.pathname).toMatch(/GeocodeServer\/findAddressCandidates$/);
    expect(geocode.searchParams.get('SingleLine')).toBe(address);
    expect(geocode.searchParams.get('outSR')).toBe('102100');
    expect(house.origin).toBe(geocode.origin);
    expect(house.pathname).toMatch(/MapServer\/63\/query$/);
    expect(house.searchParams.get('outFields')).toBe('District');
    expect(JSON.parse(house.searchParams.get('geometry'))).toMatchObject(place.location);
    expect(success).toHaveBeenCalledWith({ hd: `HD ${district}`, sd: 'SD 41', location: place.address });
    expect(failure).not.toHaveBeenCalled();
});

it.each([
    ['no candidates', Response.json({ candidates: [] })],
    ['HTML response', new Response('<html>Services Have Moved</html>')],
    ['HTTP failure', new Response(null, { status: 503 })],
    ['no district', Response.json({ candidates: [place] }), Response.json({ features: [] })],
    ['GIS error', Response.json({ candidates: [place] }), Response.json({ error: { message: 'Invalid query' } })],
])('calls the failure handler for %s', async (_, first, second) => {
    const request = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    vi.stubGlobal('fetch', request);
    const success = vi.fn();
    const failure = vi.fn();

    await new DistrictMatcher().matchAddressToLawmakers(address, success, failure);

    expect(request).toHaveBeenCalledTimes(second ? 2 : 1);
    expect(success).not.toHaveBeenCalled();
    expect(failure).toHaveBeenCalledTimes(1);
});
