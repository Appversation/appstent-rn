import { AppstentLocalization, type AppstentStringCatalog } from './Localization';
import { ViewContentCache } from './cache/ViewContentCache';

interface Manifest {
    contentEnvironment: string;
    sourceLocale: string | null;
    revisions: Record<string, string>;
}

const path = '__appstent/localization';
const revisionPattern = /^[a-f0-9]{64}$/;
const object = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

export class RemoteLocalization {
    private readonly cache = ViewContentCache.getInstance();
    private readonly requests = new Map<string, Promise<unknown>>();

    constructor(
        private readonly scope: string,
        private readonly environment: string,
        private readonly fetch: (path: string) => Promise<Response>,
    ) {}

    async load(preferredLocales: readonly string[], onMissingKey?: (key: string) => void): Promise<AppstentLocalization> {
        const result = (sourceLocale = '', catalogs: AppstentStringCatalog[] = []) =>
            new AppstentLocalization({ sourceLocale, preferredLocales, catalogs, onMissingKey });
        for (let attempt = 0; attempt < 2; attempt++) {
            const { manifest, offline } = await this.readManifest();
            if (!manifest?.sourceLocale) return result();
            const files = await Promise.all(result(manifest.sourceLocale).candidates.map(locale =>
                this.readCatalog(locale, manifest.revisions[locale], offline)));
            if (files.includes('denied')) return result();
            if (files.includes('changed') && attempt === 0) continue;
            return result(manifest.sourceLocale, files.filter(
                (file): file is AppstentStringCatalog => typeof file === 'object' && file !== null,
            ));
        }
        return result();
    }

    private key(entry: string): string {
        return `localization-v1:${this.scope}:${entry}`;
    }

    private async cached(entry: string): Promise<unknown> {
        try { return JSON.parse(await this.cache.retrieve(this.key(entry)) ?? 'null'); }
        catch { return null; }
    }

    private validManifest(value: unknown): value is Manifest {
        return object(value) && value.contentEnvironment === this.environment &&
            (value.sourceLocale === null || typeof value.sourceLocale === 'string') && object(value.revisions);
    }

    private readManifest(): Promise<{ manifest: Manifest | null; offline: boolean }> {
        return this.share('manifest', async () => {
            const response = await this.fetch(path).catch(() => null);
            if (!response || response.status === 429 || response.status >= 500) {
                const cached = await this.cached('manifest');
                return { manifest: this.validManifest(cached) ? cached : null, offline: true };
            }
            if (!response.ok) {
                await this.cache.store(this.key('manifest'), 'null');
                return { manifest: null, offline: false };
            }
            const value: unknown = await response.json();
            if (!this.validManifest(value)) throw new Error('Invalid Appstent localization manifest.');
            await this.cache.store(this.key('manifest'), JSON.stringify(value));
            return { manifest: value, offline: false };
        });
    }

    private async readCatalog(locale: string, revision: string, offline: boolean):
        Promise<AppstentStringCatalog | 'changed' | 'denied' | null> {
        if (typeof revision !== 'string' || !revisionPattern.test(revision)) return null;
        const entry = `catalog:${locale}:${revision}`;
        const cached = await this.cached(entry);
        if (this.validCatalog(cached, locale)) return cached;
        if (offline) return null;
        return this.share(entry, async () => {
            const response = await this.fetch(`${path}?locale=${encodeURIComponent(locale)}`).catch(() => null);
            if (!response) return null;
            if (response.status === 401 || response.status === 403) {
                await this.cache.store(this.key('manifest'), 'null');
                return 'denied';
            }
            if (response.status === 404) return 'changed';
            if (!response.ok) return null;
            const value: unknown = await response.json();
            if (!object(value) || value.contentEnvironment !== this.environment || value.locale !== locale) {
                throw new Error('Invalid Appstent catalog response.');
            }
            if (value.revision !== revision) return 'changed';
            if (!this.validCatalog(value.catalog, locale)) throw new Error('Invalid Appstent string catalog.');
            await this.cache.store(this.key(entry), JSON.stringify(value.catalog));
            return value.catalog;
        });
    }

    private validCatalog(value: unknown, locale: string): value is AppstentStringCatalog {
        return object(value) && value.catalogVersion === 1 && value.locale === locale && object(value.strings) &&
            Object.values(value.strings).every(text => typeof text === 'string');
    }

    private share<T>(entry: string, load: () => Promise<T>): Promise<T> {
        const pending = this.requests.get(entry);
        if (pending) return pending as Promise<T>;
        const task = load().finally(() => this.requests.delete(entry));
        this.requests.set(entry, task);
        return task;
    }
}
