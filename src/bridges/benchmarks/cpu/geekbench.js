/**
 * Geekbench 7 CPU benchmark bridge
 *
 * PURPOSE:
 * Fetch the Geekbench processor benchmark page, parse the
 * Single-Core and Multi-Core tables, join both tables, and return
 * normalized CPU records.
 *
 * LOCATION:
 * src/bridges/benchmarks/cpu/geekbench.js
 *
 * MAIN FUNCTION:
 * const result = await fetchGeekbenchProcessors();
 *
 * FORCE REFRESH:
 * const result = await fetchGeekbenchProcessors({
 *   forceRefresh: true
 * });
 *
 * REQUIREMENTS:
 * npm install cheerio
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as cheerio from "cheerio";
import { chromium } from "playwright";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DISK_CACHE_PATH = path.resolve(
    __dirname,
    "../../../../.cache/geekbench_cpu.json"
);

const SOURCE_URL =
    "https://browser.geekbench.com/processor-benchmarks";

const BENCHMARK_NAME = "Geekbench";
const BENCHMARK_VERSION = 7;

const DEFAULT_CACHE_TTL_MS =
    Number.POSITIVE_INFINITY;

const DEFAULT_TIMEOUT_MS = 25_000;

const MIN_EXPECTED_ROWS = 100;

let memoryCache = null;
let inFlightFetch = null;

/**
 * Fetch and return all available Geekbench processor records.
 *
 * @param {object} options
 * @param {boolean} [options.forceRefresh=false]
 * @param {number} [options.cacheTtl=7200000]
 * @param {number} [options.timeout=25000]
 * @param {string} [options.url]
 *
 * @returns {Promise<{
 *   data: Array<object>,
 *   meta: object,
 *   errors: Array<object>
 * }>}
 */
export async function fetchGeekbenchProcessors(
    {
        forceRefresh = false,
        cacheTtl = DEFAULT_CACHE_TTL_MS,
        timeout = DEFAULT_TIMEOUT_MS,
        url = SOURCE_URL
    } = {}
) {
    const cachedResult = await getCachedResult(
        cacheTtl
    );

    if (!forceRefresh && cachedResult) {
        return cachedResult;
    }

    if (!forceRefresh && inFlightFetch) {
        return inFlightFetch;
    }

    const runFetch = async () => {
        const fetchedAt =
            new Date().toISOString();

        const html = await downloadGeekbenchHtml({
            url,
            timeout
        });

        const processors = parseGeekbenchHtml(
            html,
            {
                sourceUrl: url,
                fetchedAt
            }
        );

        const completeCount =
            processors.filter(
                processor =>
                    processor.singleCoreScore !== null &&
                    processor.multiCoreScore !== null
            ).length;

        const singleOnlyCount =
            processors.filter(
                processor =>
                    processor.singleCoreScore !== null &&
                    processor.multiCoreScore === null
            ).length;

        const multiOnlyCount =
            processors.filter(
                processor =>
                    processor.singleCoreScore === null &&
                    processor.multiCoreScore !== null
            ).length;

        const result = {
            data: processors,

            meta: {
                source: "geekbench",
                benchmark: BENCHMARK_NAME,
                version: BENCHMARK_VERSION,

                count: processors.length,
                completeCount,
                singleOnlyCount,
                multiOnlyCount,

                cached: false,
                cacheAgeSeconds: 0,

                fetchedAt,
                sourceUrl: url
            },

            errors: []
        };

        memoryCache = {
            savedAt: Date.now(),
            result
        };

        await saveDiskCache(memoryCache);

        return result;
    };

    inFlightFetch = runFetch().finally(() => {
        inFlightFetch = null;
    });

    return inFlightFetch;
}

/**
 * Downloads Geekbench HTML.
 *
 * First tries the lightweight Node fetch method. If Geekbench
 * rejects it with HTTP 403, the function retries using a real
 * Chromium browser through Playwright.
 */
async function downloadGeekbenchHtml({
    url,
    timeout
}) {
    const directResult =
        await tryDirectDownload({
            url,
            timeout
        });

    if (directResult.ok) {
        return directResult.html;
    }

    if (directResult.status !== 403) {
        throw new Error(
            directResult.error ||
            `Geekbench returned HTTP ${directResult.status}`
        );
    }

    console.warn(
        "[Geekbench] Direct request returned HTTP 403. " +
        "Retrying with Chromium."
    );

    return downloadWithChromium({
        url,
        timeout
    });
}

/**
 * Lightweight direct HTTP attempt.
 */
async function tryDirectDownload({
    url,
    timeout
}) {
    const controller =
        new AbortController();

    const timeoutId = setTimeout(
        () => controller.abort(),
        timeout
    );

    try {
        const response = await fetch(url, {
            method: "GET",
            signal: controller.signal,
            redirect: "follow",

            headers: {
                "User-Agent":
                    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) " +
                    "AppleWebKit/537.36 (KHTML, like Gecko) " +
                    "Chrome/130.0.0.0 Safari/537.36",

                Accept:
                    "text/html,application/xhtml+xml," +
                    "application/xml;q=0.9,image/avif," +
                    "image/webp,*/*;q=0.8",

                "Accept-Language":
                    "en-US,en;q=0.9",

                "Accept-Encoding":
                    "gzip, deflate, br",

                "Cache-Control":
                    "no-cache",

                Pragma:
                    "no-cache",

                "Sec-Fetch-Dest":
                    "document",

                "Sec-Fetch-Mode":
                    "navigate",

                "Sec-Fetch-Site":
                    "none",

                "Sec-Fetch-User":
                    "?1",

                "Upgrade-Insecure-Requests":
                    "1"
            }
        });

        if (!response.ok) {
            const responseBody =
                await response.text().catch(
                    () => ""
                );

            return {
                ok: false,
                status: response.status,

                error:
                    `Geekbench returned HTTP ${response.status}` +
                    (
                        responseBody
                            ? `: ${responseBody.slice(0, 200)}`
                            : ""
                    )
            };
        }

        const html = await response.text();

        if (!html.trim()) {
            return {
                ok: false,
                status: response.status,
                error:
                    "Geekbench returned empty HTML"
            };
        }

        return {
            ok: true,
            status: response.status,
            html
        };
    } catch (error) {
        const timedOut =
            error?.name === "AbortError" ||
            error?.name === "TimeoutError";

        return {
            ok: false,
            status: 0,

            error: timedOut
                ? `Geekbench request timed out after ${timeout} ms`
                : error instanceof Error
                    ? error.message
                    : String(error)
        };
    } finally {
        clearTimeout(timeoutId);
    }
}

/**
 * Downloads the page using an actual Chromium browser.
 *
 * Used only when the lightweight request receives HTTP 403.
 */
async function downloadWithChromium({
    url,
    timeout
}) {
    let browser;

    try {
        browser = await chromium.launch({
            headless: true
        });

        const context =
            await browser.newContext({
                locale: "en-US",

                userAgent:
                    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) " +
                    "AppleWebKit/537.36 (KHTML, like Gecko) " +
                    "Chrome/130.0.0.0 Safari/537.36",

                viewport: {
                    width: 1440,
                    height: 900
                }
            });

        const page =
            await context.newPage();

        page.setDefaultNavigationTimeout(
            timeout
        );

        const response =
            await page.goto(url, {
                waitUntil: "domcontentloaded",
                timeout
            });

        if (!response) {
            throw new Error(
                "Chromium received no response from Geekbench"
            );
        }

        if (!response.ok()) {
            throw new Error(
                `Geekbench returned HTTP ${response.status()} in Chromium`
            );
        }

        await page.waitForSelector(
            "table",
            {
                timeout
            }
        );

        const tableCount =
            await page.locator("table").count();

        if (tableCount < 2) {
            throw new Error(
                `Expected at least two Geekbench tables, found ${tableCount}`
            );
        }

        const html =
            await page.content();

        if (!html.trim()) {
            throw new Error(
                "Chromium returned empty Geekbench HTML"
            );
        }

        return html;
    } catch (error) {
        const timedOut =
            error?.name === "TimeoutError";

        if (timedOut) {
            throw new Error(
                `Geekbench Chromium request timed out after ${timeout} ms`
            );
        }

        throw error;
    } finally {
        if (browser) {
            await browser.close();
        }
    }
}

/**
 * Parse already-downloaded Geekbench HTML.
 *
 * This function has no networking and can be tested using
 * a saved HTML fixture.
 *
 * @param {string} html
 * @param {object} options
 * @param {string} [options.sourceUrl]
 * @param {string} [options.fetchedAt]
 *
 * @returns {Array<object>}
 */
export function parseGeekbenchHtml(
    html,
    {
        sourceUrl = SOURCE_URL,
        fetchedAt = new Date().toISOString()
    } = {}
) {
    if (
        typeof html !== "string" ||
        !html.trim()
    ) {
        throw new Error(
            "Geekbench HTML is empty"
        );
    }

    const $ = cheerio.load(html);

    validateGeekbenchPage($);

    const benchmarkTables =
        findBenchmarkTables($);

    const processors =
        joinBenchmarkTables({
            singleRows:
                benchmarkTables.singleRows,

            multiRows:
                benchmarkTables.multiRows,

            sourceUrl,
            fetchedAt
        });

    if (
        processors.length <
        MIN_EXPECTED_ROWS
    ) {
        throw new Error(
            "Geekbench parsing produced only " +
            `${processors.length} CPU records. ` +
            "The page layout may have changed."
        );
    }

    return processors;
}

/**
 * Check that the response resembles the expected page.
 */
function validateGeekbenchPage($) {
    const title = $("title")
        .first()
        .text()
        .replace(/\s+/g, " ")
        .trim();

    const heading = $("h1")
        .first()
        .text()
        .replace(/\s+/g, " ")
        .trim();

    const bodyText = $("body")
        .text()
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 5000);

    const combinedText = [
        title,
        heading,
        bodyText
    ].join(" ");

    if (
        !/geekbench/i.test(combinedText) ||
        !/processor/i.test(combinedText)
    ) {
        throw new Error(
            "The response does not appear to be the " +
            "Geekbench processor benchmark page"
        );
    }
}

/**
 * Locate and parse the Single-Core and Multi-Core tables.
 */
function findBenchmarkTables($) {
    const candidates = [];

    $("table").each((_, table) => {
        const rows = parseBenchmarkTable(
            $,
            table
        );

        if (rows.length === 0) {
            return;
        }

        candidates.push({
            element: table,
            type: detectBenchmarkType(
                $,
                table
            ),
            rows
        });
    });

    if (candidates.length < 2) {
        throw new Error(
            "Expected at least two Geekbench " +
            `benchmark tables, found ${candidates.length}`
        );
    }

    let singleTable =
        candidates.find(
            candidate =>
                candidate.type === "single"
        );

    let multiTable =
        candidates.find(
            candidate =>
                candidate.type === "multi"
        );

    /*
     * Fallback for the current page structure:
     *
     * First benchmark table  = Single-Core
     * Second benchmark table = Multi-Core
     */
    if (!singleTable) {
        singleTable = candidates[0];
    }

    if (!multiTable) {
        multiTable = candidates.find(
            candidate =>
                candidate !== singleTable
        );
    }

    if (!singleTable || !multiTable) {
        throw new Error(
            "Could not identify both Geekbench tables"
        );
    }

    if (
        singleTable.rows.length <
        MIN_EXPECTED_ROWS
    ) {
        throw new Error(
            "Only " +
            `${singleTable.rows.length} ` +
            "Single-Core rows were parsed. " +
            "The Geekbench page structure may have changed."
        );
    }

    if (
        multiTable.rows.length <
        MIN_EXPECTED_ROWS
    ) {
        throw new Error(
            "Only " +
            `${multiTable.rows.length} ` +
            "Multi-Core rows were parsed. " +
            "The Geekbench page structure may have changed."
        );
    }

    return {
        singleRows: singleTable.rows,
        multiRows: multiTable.rows
    };
}

/**
 * Detect whether a table represents Single-Core or Multi-Core data.
 */
function detectBenchmarkType(
    $,
    table
) {
    const currentTable = $(table);

    const context = [
        currentTable.attr("id"),
        currentTable.attr("class"),

        currentTable
            .prevAll("h1, h2, h3, h4")
            .first()
            .text(),

        currentTable
            .parent()
            .prevAll("h1, h2, h3, h4")
            .first()
            .text(),

        currentTable
            .closest("section, div")
            .attr("id"),

        currentTable
            .closest("section, div")
            .attr("class")
    ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

    if (
        /single[\s_-]*core/.test(context)
    ) {
        return "single";
    }

    if (
        /multi[\s_-]*core/.test(context)
    ) {
        return "multi";
    }

    return null;
}

/**
 * Parse one Geekbench HTML table.
 */
function parseBenchmarkTable(
    $,
    table
) {
    const records = [];

    $(table)
        .find("tr")
        .each((_, row) => {
            const cells = $(row)
                .find("td");

            if (cells.length < 2) {
                return;
            }

            const processorLabel =
                $(cells[0])
                    .text()
                    .replace(/\s+/g, " ")
                    .trim();

            const score =
                parsePositiveInteger(
                    $(cells[1]).text()
                );

            if (
                !processorLabel ||
                score === null
            ) {
                return;
            }

            records.push({
                processorLabel,
                score
            });
        });

    return records;
}

/**
 * Join Single-Core and Multi-Core records by Geekbench's
 * complete processor label.
 */
function joinBenchmarkTables({
    singleRows,
    multiRows,
    sourceUrl,
    fetchedAt
}) {
    const processorMap =
        new Map();

    for (const row of singleRows) {
        processorMap.set(
            createComparisonKey(
                row.processorLabel
            ),
            {
                processorLabel:
                    row.processorLabel,

                singleCoreScore:
                    row.score,

                multiCoreScore:
                    null
            }
        );
    }

    for (const row of multiRows) {
        const comparisonKey =
            createComparisonKey(
                row.processorLabel
            );

        const existing =
            processorMap.get(
                comparisonKey
            );

        if (existing) {
            existing.multiCoreScore =
                row.score;

            continue;
        }

        processorMap.set(
            comparisonKey,
            {
                processorLabel:
                    row.processorLabel,

                singleCoreScore:
                    null,

                multiCoreScore:
                    row.score
            }
        );
    }

    return Array.from(
        processorMap.values()
    )
        .map(record => {
            const details =
                parseProcessorLabel(
                    record.processorLabel
                );

            return {
                id: createSlug(
                    details.fullName
                ),

                name: details.name,

                fullName:
                    details.fullName,

                manufacturer:
                    detectManufacturer(
                        details.name
                    ),

                clockGhz:
                    details.clockGhz,

                cores:
                    details.cores,

                singleCoreScore:
                    record.singleCoreScore,

                multiCoreScore:
                    record.multiCoreScore,

                benchmark:
                    BENCHMARK_NAME,

                version:
                    BENCHMARK_VERSION,

                source:
                    "geekbench",

                sourceUrl,

                fetchedAt
            };
        })
        .sort((a, b) => {
            const singleDifference =
                (b.singleCoreScore ?? 0) -
                (a.singleCoreScore ?? 0);

            if (singleDifference !== 0) {
                return singleDifference;
            }

            return (
                (b.multiCoreScore ?? 0) -
                (a.multiCoreScore ?? 0)
            );
        });
}

/**
 * Parse Geekbench's processor label.
 *
 * Expected example:
 *
 * AMD Ryzen 5 3600 3.6 GHz (6 cores)
 */
function parseProcessorLabel(value) {
    const fullName = String(value)
        .replace(/\s+/g, " ")
        .trim();

    const match = fullName.match(
        /^(.*?)\s+(\d+(?:\.\d+)?)\s*GHz\s+\((\d+)\s+cores?\)$/i
    );

    if (!match) {
        return {
            name: fullName,
            fullName,
            clockGhz: null,
            cores: null
        };
    }

    const name = match[1].trim();

    const clockGhz =
        Number.parseFloat(match[2]);

    const cores =
        Number.parseInt(
            match[3],
            10
        );

    return {
        name,
        fullName,

        clockGhz:
            Number.isFinite(clockGhz)
                ? clockGhz
                : null,

        cores:
            Number.isInteger(cores) &&
                cores > 0
                ? cores
                : null
    };
}

/**
 * Parse a positive integer score.
 */
function parsePositiveInteger(value) {
    const cleaned = String(
        value ?? ""
    ).replace(/[^\d]/g, "");

    if (!cleaned) {
        return null;
    }

    const number =
        Number.parseInt(
            cleaned,
            10
        );

    return Number.isInteger(number) &&
        number > 0
        ? number
        : null;
}

/**
 * Normalize a complete label for joining tables.
 */
function createComparisonKey(value) {
    return String(value)
        .normalize("NFKC")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
}

/**
 * Create a URL-safe stable identifier.
 */
function createSlug(value) {
    return String(value)
        .normalize("NFKD")
        .toLowerCase()
        .replace(/['’]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
}

/**
 * Identify CPU manufacturer.
 */
function detectManufacturer(name) {
    const normalized = String(name)
        .trim()
        .toLowerCase();

    if (
        normalized.startsWith("amd ")
    ) {
        return "AMD";
    }

    if (
        normalized.startsWith("intel ")
    ) {
        return "Intel";
    }

    if (
        normalized.startsWith("apple ")
    ) {
        return "Apple";
    }

    if (
        normalized.startsWith("qualcomm ")
    ) {
        return "Qualcomm";
    }

    if (
        normalized.startsWith("snapdragon ")
    ) {
        return "Qualcomm";
    }

    if (
        normalized.startsWith("microsoft ")
    ) {
        return "Microsoft";
    }

    if (
        normalized.startsWith("mediatek ")
    ) {
        return "MediaTek";
    }

    if (
        normalized.startsWith("samsung ")
    ) {
        return "Samsung";
    }

    return "Unknown";
}

/**
 * Return a valid cached result from memory or disk, or null when absent
 * or expired.
 */
async function getCachedResult(
    cacheTtl
) {
    if (!memoryCache) {
        memoryCache = await loadDiskCache();
    }

    if (!memoryCache) {
        return null;
    }

    const cacheAge =
        Date.now() -
        memoryCache.savedAt;

    if (Number.isFinite(cacheTtl) && cacheAge >= cacheTtl) {
        memoryCache = null;
        return null;
    }

    return {
        ...memoryCache.result,

        meta: {
            ...memoryCache.result.meta,

            cached: true,

            cacheAgeSeconds:
                Math.floor(
                    cacheAge / 1000
                )
        }
    };
}

async function loadDiskCache() {
    try {
        const raw = await fs.readFile(DISK_CACHE_PATH, "utf8");
        const parsed = JSON.parse(raw);
        if (parsed?.savedAt && parsed?.result?.data?.length) {
            return parsed;
        }
    } catch {
        // Cache file absent or unreadable
    }
    return null;
}

async function saveDiskCache(cacheEntry) {
    try {
        await fs.mkdir(path.dirname(DISK_CACHE_PATH), { recursive: true });
        await fs.writeFile(DISK_CACHE_PATH, JSON.stringify(cacheEntry), "utf8");
    } catch (error) {
        console.warn("[Geekbench] Failed to write disk cache:", error?.message || error);
    }
}

/**
 * Clear the in-memory and disk Geekbench cache.
 */
export async function clearGeekbenchCache() {
    memoryCache = null;
    try {
        await fs.unlink(DISK_CACHE_PATH);
    } catch {
        // Ignore if already absent
    }
}

/**
 * Search the full Geekbench data using a partial CPU name.
 *
 * Example:
 *
 * const result = await searchGeekbenchProcessors("Ryzen 5 3600");
 */
export async function searchGeekbenchProcessors(
    query,
    options = {}
) {
    const result =
        await fetchGeekbenchProcessors(
            options
        );

    const searchWords =
        String(query ?? "")
            .trim()
            .toLowerCase()
            .split(/\s+/)
            .filter(Boolean);

    if (searchWords.length === 0) {
        return result;
    }

    const matches =
        result.data.filter(
            processor => {
                const searchableText = [
                    processor.name,
                    processor.fullName,
                    processor.manufacturer
                ]
                    .filter(Boolean)
                    .join(" ")
                    .toLowerCase();

                return searchWords.every(
                    word =>
                        searchableText.includes(
                            word
                        )
                );
            }
        );

    return {
        data: matches,

        meta: {
            ...result.meta,

            query:
                String(query).trim(),

            count:
                matches.length,

            totalAvailableCount:
                result.meta.count
        },

        errors: []
    };
}

/**
 * Find an exact CPU model by normalized CPU name.
 *
 * Example:
 *
 * const cpu = await findGeekbenchProcessor(
 *   "AMD Ryzen 5 3600"
 * );
 */
export async function findGeekbenchProcessor(
    cpuName,
    options = {}
) {
    const result =
        await fetchGeekbenchProcessors(
            options
        );

    const target =
        normalizeCpuName(cpuName);

    if (!target) {
        return null;
    }

    return (
        result.data.find(
            processor =>
                normalizeCpuName(
                    processor.name
                ) === target
        ) ?? null
    );
}

/**
 * Find one processor by its generated ID.
 */
export async function findGeekbenchProcessorById(
    processorId,
    options = {}
) {
    const result =
        await fetchGeekbenchProcessors(
            options
        );

    const target = String(
        processorId ?? ""
    )
        .trim()
        .toLowerCase();

    if (!target) {
        return null;
    }

    return (
        result.data.find(
            processor =>
                processor.id === target
        ) ?? null
    );
}

/**
 * Basic deterministic CPU-name normalization.
 *
 * This is intentionally conservative. Marketplace aliases and
 * advanced matching should later live in a separate CPU matcher.
 */
function normalizeCpuName(value) {
    return String(value ?? "")
        .normalize("NFKC")
        .toLowerCase()

        .replace(
            /\bprocessor\b/g,
            " "
        )

        .replace(
            /\bcpu\b/g,
            " "
        )

        .replace(
            /\b\d+(?:\.\d+)?\s*ghz\b/g,
            " "
        )

        .replace(
            /\(\s*\d+\s+cores?\s*\)/g,
            " "
        )

        .replace(
            /[^a-z0-9]+/g,
            " "
        )

        .replace(/\s+/g, " ")
        .trim();
}