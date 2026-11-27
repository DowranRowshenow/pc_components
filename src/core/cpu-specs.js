(function (App) {
  "use strict";

  // ─── Architecture capability profiles keyed by id ─────────────────────────
  const CPU_ARCH_PROFILES = {
    // Intel Arrow Lake (Core Ultra 200 desktop)
    intel_arrow: {
      arch: "Arrow Lake",
      socket: "LGA1851",
      node: "TSMC N3B",
      ddr: "DDR5",
      pcie: "PCIe 5.0",
      igpu: true,
      igpuNote: "Intel Xe iGPU",
      efCores: true
    },
    // Intel Raptor Lake Refresh (14th Gen)
    intel_raptor_r: {
      arch: "Raptor Lake-R",
      socket: "LGA1700",
      node: "Intel 7",
      ddr: "DDR4/5",
      pcie: "PCIe 5.0",
      igpu: true,
      igpuNote: "Intel UHD 770",
      efCores: true
    },
    // Intel Raptor Lake (13th Gen)
    intel_raptor: {
      arch: "Raptor Lake",
      socket: "LGA1700",
      node: "Intel 7",
      ddr: "DDR4/5",
      pcie: "PCIe 5.0",
      igpu: true,
      igpuNote: "Intel UHD 770",
      efCores: true
    },
    // Intel Alder Lake (12th Gen)
    intel_alder: {
      arch: "Alder Lake",
      socket: "LGA1700",
      node: "Intel 7",
      ddr: "DDR4/5",
      pcie: "PCIe 5.0",
      igpu: true,
      igpuNote: "Intel UHD 770",
      efCores: true
    },
    // Intel Rocket Lake (11th Gen)
    intel_rocket: {
      arch: "Rocket Lake",
      socket: "LGA1200",
      node: "14nm",
      ddr: "DDR4",
      pcie: "PCIe 4.0",
      igpu: true,
      igpuNote: "Intel UHD 750",
      efCores: false
    },
    // Intel Comet Lake (10th Gen)
    intel_comet: {
      arch: "Comet Lake",
      socket: "LGA1200",
      node: "14nm",
      ddr: "DDR4",
      pcie: "PCIe 3.0",
      igpu: true,
      igpuNote: "Intel UHD 630",
      efCores: false
    },
    // Intel Coffee Lake Refresh (9th Gen)
    intel_coffee: {
      arch: "Coffee Lake-R",
      socket: "LGA1151v2",
      node: "14nm",
      ddr: "DDR4",
      pcie: "PCIe 3.0",
      igpu: true,
      igpuNote: "Intel UHD 630",
      efCores: false
    },
    // Intel Kaby Lake / Skylake (6th-7th Gen)
    intel_kaby: {
      arch: "Kaby Lake",
      socket: "LGA1151",
      node: "14nm",
      ddr: "DDR4",
      pcie: "PCIe 3.0",
      igpu: true,
      igpuNote: "Intel HD 630",
      efCores: false
    },
    intel_skylake: {
      arch: "Skylake",
      socket: "LGA1151",
      node: "14nm",
      ddr: "DDR4",
      pcie: "PCIe 3.0",
      igpu: true,
      igpuNote: "Intel HD 530",
      efCores: false
    },
    // Intel Haswell (4th Gen)
    intel_haswell: {
      arch: "Haswell",
      socket: "LGA1150",
      node: "22nm",
      ddr: "DDR3",
      pcie: "PCIe 3.0",
      igpu: true,
      igpuNote: "Intel HD 4600",
      efCores: false
    },
    // Intel Ivy Bridge / Sandy Bridge (2nd-3rd Gen)
    intel_ivy: {
      arch: "Ivy Bridge",
      socket: "LGA1155",
      node: "22nm",
      ddr: "DDR3",
      pcie: "PCIe 3.0",
      igpu: true,
      igpuNote: "Intel HD 4000",
      efCores: false
    },
    intel_sandy: {
      arch: "Sandy Bridge",
      socket: "LGA1155",
      node: "32nm",
      ddr: "DDR3",
      pcie: "PCIe 2.0",
      igpu: true,
      igpuNote: "Intel HD 3000",
      efCores: false
    },
    // AMD Zen 5 (Ryzen 9000)
    amd_zen5: {
      arch: "Zen 5",
      socket: "AM5",
      node: "TSMC N4P",
      ddr: "DDR5",
      pcie: "PCIe 5.0",
      igpu: true,
      igpuNote: "RDNA 2 iGPU",
      efCores: false
    },
    // AMD Zen 4 (Ryzen 7000)
    amd_zen4: {
      arch: "Zen 4",
      socket: "AM5",
      node: "TSMC N5",
      ddr: "DDR5",
      pcie: "PCIe 5.0",
      igpu: true,
      igpuNote: "RDNA 2 iGPU",
      efCores: false
    },
    // AMD Zen 3 (Ryzen 5000)
    amd_zen3: {
      arch: "Zen 3",
      socket: "AM4",
      node: "TSMC N7",
      ddr: "DDR4",
      pcie: "PCIe 4.0",
      igpu: false,
      igpuNote: "",
      efCores: false
    },
    // AMD Zen 3 with iGPU (Ryzen 5000G)
    amd_zen3g: {
      arch: "Zen 3 (APU)",
      socket: "AM4",
      node: "TSMC N7",
      ddr: "DDR4",
      pcie: "PCIe 3.0",
      igpu: true,
      igpuNote: "Radeon Vega iGPU",
      efCores: false
    },
    // AMD Zen 2 (Ryzen 3000)
    amd_zen2: {
      arch: "Zen 2",
      socket: "AM4",
      node: "TSMC N7",
      ddr: "DDR4",
      pcie: "PCIe 4.0",
      igpu: false,
      igpuNote: "",
      efCores: false
    },
    unknown: {
      arch: "Unknown",
      socket: "—",
      node: "—",
      ddr: "—",
      pcie: "—",
      igpu: false,
      igpuNote: "",
      efCores: false
    }
  };

  // ─── Core/thread counts by model slug ─────────────────────────────────────
  // [regex, cores, threads, tdp, cacheL3mb]
  const MODEL_CORE_TABLE = [
    // Intel Arrow Lake
    [/core ultra 9 285k/i, 24, 24, 125, 36],
    [/core ultra 7 265k[f]?/i, 20, 20, 125, 30],
    [/core ultra 5 245k[f]?/i, 14, 14, 125, 24],
    // Intel 14th Gen
    [/i9-14900k[fs]?/i, 24, 32, 125, 36],
    [/i9-14900f?/i, 24, 32, 65, 36],
    [/i7-14700k[f]?/i, 20, 28, 125, 33],
    [/i7-14700f?/i, 20, 28, 65, 33],
    [/i5-14600k[f]?/i, 14, 20, 125, 24],
    [/i5-14600/i, 14, 20, 65, 24],
    [/i5-14500/i, 14, 20, 65, 24],
    [/i5-14400[f]?/i, 10, 16, 65, 20],
    [/i3-14100[f]?/i, 4, 8, 60, 12],
    // Intel 13th Gen
    [/i9-13900k[fs]?/i, 24, 32, 125, 36],
    [/i9-13900f?/i, 24, 32, 65, 36],
    [/i7-13700k[f]?/i, 16, 24, 125, 30],
    [/i7-13700f?/i, 16, 24, 65, 30],
    [/i5-13600k[f]?/i, 14, 20, 125, 24],
    [/i5-13500/i, 14, 20, 65, 24],
    [/i5-13490f/i, 10, 16, 65, 24],
    [/i5-13400[f]?/i, 10, 16, 65, 20],
    [/i3-13100[f]?/i, 4, 8, 60, 12],
    // Intel 12th Gen
    [/i9-12900k[f]?/i, 16, 24, 125, 30],
    [/i9-12900f?/i, 16, 24, 65, 30],
    [/i7-12700k[f]?/i, 12, 20, 125, 25],
    [/i7-12700f?/i, 12, 20, 65, 25],
    [/i5-12600k[f]?/i, 10, 16, 125, 20],
    [/i5-12500/i, 6, 12, 65, 18],
    [/i5-12490f/i, 6, 12, 65, 20],
    [/i5-12400[f]?/i, 6, 12, 65, 18],
    [/i3-12100[f]?/i, 4, 8, 60, 12],
    // Intel 11th Gen
    [/i9-11900k[f]?/i, 8, 16, 125, 16],
    [/i9-11900f/i, 8, 16, 65, 16],
    [/i7-11700k[f]?/i, 8, 16, 125, 16],
    [/i7-11700f/i, 8, 16, 65, 16],
    [/i5-11600k/i, 6, 12, 125, 12],
    [/i5-11400[f]?/i, 6, 12, 65, 12],
    // Intel 10th Gen
    [/i9-10900k/i, 10, 20, 125, 20],
    [/i9-10900f/i, 10, 20, 65, 20],
    [/i7-10700k/i, 8, 16, 125, 16],
    [/i7-10700[f]?/i, 8, 16, 65, 16],
    [/i5-10600k/i, 6, 12, 125, 12],
    [/i5-10400[f]?/i, 6, 12, 65, 12],
    [/i3-10100[f]?/i, 4, 8, 65, 6],
    // Intel 9th Gen
    [/i5-9600kf?/i, 6, 6, 95, 9],
    [/i5-9400f?/i, 6, 6, 65, 9],
    [/i3-9100f?/i, 4, 4, 65, 6],
    // Intel 7th / 6th Gen
    [/i7-7700/i, 4, 8, 65, 8],
    [/i5-7600/i, 4, 4, 65, 6],
    [/i7-6700/i, 4, 8, 65, 8],
    [/i5-6600/i, 4, 4, 65, 6],
    [/i3-6100t/i, 2, 4, 35, 3],
    [/i3-6100/i, 2, 4, 51, 3],
    // Intel 4th / 3rd / 2nd Gen
    [/i7-4790/i, 4, 8, 84, 8],
    [/i5-4590|i5-4440|i5-4430/i, 4, 4, 84, 6],
    [/i3-4160/i, 2, 4, 54, 3],
    [/i7-3770/i, 4, 8, 77, 8],
    [/i5-3570|i5-3550|i5-3330/i, 4, 4, 77, 6],
    [/i3-3240/i, 2, 4, 55, 3],
    [/i7-2700k/i, 4, 8, 95, 8],
    [/i5-2500/i, 4, 4, 95, 6],
    [/i3-2130/i, 2, 4, 65, 3],
    // AMD Ryzen 9000
    [/ryzen 9 9950x3d/i, 16, 32, 170, 128],
    [/ryzen 9 9950x/i, 16, 32, 170, 64],
    [/ryzen 9 9900x3d/i, 12, 24, 120, 128],
    [/ryzen 9 9900x/i, 12, 24, 120, 64],
    [/ryzen 7 9800x3d/i, 8, 16, 120, 96],
    [/ryzen 7 9700x/i, 8, 16, 65, 32],
    [/ryzen 5 9600x/i, 6, 12, 65, 32],
    [/ryzen 5 9600(?!x)/i, 6, 12, 65, 32],
    // AMD Ryzen 7000
    [/ryzen 9 7950x3?d?/i, 16, 32, 170, 128],
    [/ryzen 9 7900x3?d?/i, 12, 24, 170, 128],
    [/ryzen 9 7900(?![x])/i, 12, 24, 65, 64],
    [/ryzen 7 7800x3d/i, 8, 16, 120, 96],
    [/ryzen 7 7700x/i, 8, 16, 105, 32],
    [/ryzen 7 7700(?![x])/i, 8, 16, 65, 32],
    [/ryzen 5 7600x/i, 6, 12, 105, 32],
    [/ryzen 5 7600(?![x])/i, 6, 12, 65, 32],
    [/ryzen 5 7500f/i, 6, 12, 65, 32],
    // AMD Ryzen 5000
    [/ryzen 9 5950x/i, 16, 32, 105, 64],
    [/ryzen 9 5900x/i, 12, 24, 105, 64],
    [/ryzen 9 5900(?!x)/i, 12, 24, 65, 64],
    [/ryzen 7 5800x3d/i, 8, 16, 105, 96],
    [/ryzen 7 5800x/i, 8, 16, 105, 32],
    [/ryzen 7 5800(?![x3])/i, 8, 16, 65, 32],
    [/ryzen 7 5700x3d/i, 8, 16, 105, 96],
    [/ryzen 7 5700x/i, 8, 16, 65, 32],
    [/ryzen 7 5700g/i, 8, 16, 65, 16],
    [/ryzen 5 5600x/i, 6, 12, 65, 32],
    [/ryzen 5 5600(?![xg])/i, 6, 12, 65, 32],
    [/ryzen 5 5600g/i, 6, 12, 65, 16],
    [/ryzen 5 5500/i, 6, 12, 65, 16],
    [/ryzen 3 5300g/i, 4, 8, 65, 8],
    // AMD Ryzen 3000
    [/ryzen 9 3950x/i, 16, 32, 105, 64],
    [/ryzen 9 3900x/i, 12, 24, 105, 64],
    [/ryzen 7 3800x/i, 8, 16, 105, 32],
    [/ryzen 7 3700x/i, 8, 16, 65, 32],
    [/ryzen 5 3600x/i, 6, 12, 95, 32],
    [/ryzen 5 3600(?![x])/i, 6, 12, 65, 32],
    [/ryzen 5 3500x/i, 6, 6, 65, 32],
    [/ryzen 3 3300x/i, 4, 8, 65, 16],
    [/ryzen 3 3100/i, 4, 8, 65, 16]
  ];

  // ─── Detect architecture id from canonical name ────────────────────────────
  function detectCpuArchId(name = "") {
    // Intel Arrow Lake (Core Ultra 200 desktop)
    if (/core ultra \d+ \d{3}[kf]?$/i.test(name) || /ultra [579] 2\d{2}/i.test(name)) return "intel_arrow";
    // Intel 14th Gen
    if (/i[3579]-14\d{3}/i.test(name)) return "intel_raptor_r";
    // Intel 13th Gen
    if (/i[3579]-13\d{3}/i.test(name)) return "intel_raptor";
    // Intel 12th Gen
    if (/i[3579]-12\d{3}/i.test(name)) return "intel_alder";
    // Intel 11th Gen
    if (/i[3579]-11\d{3}/i.test(name)) return "intel_rocket";
    // Intel 10th Gen
    if (/i[3579]-10\d{3}/i.test(name)) return "intel_comet";
    // Intel 9th Gen
    if (/i[3579]-9\d{3}/i.test(name)) return "intel_coffee";
    // Intel 7th / 6th / 4th / 3rd / 2nd Gen
    if (/i[3579]-7\d{3}/i.test(name)) return "intel_kaby";
    if (/i[3579]-6\d{3}/i.test(name)) return "intel_skylake";
    if (/i[3579]-4\d{3}/i.test(name)) return "intel_haswell";
    if (/i[3579]-3\d{3}/i.test(name)) return "intel_ivy";
    if (/i[3579]-2\d{3}/i.test(name)) return "intel_sandy";
    // AMD Zen 5 (Ryzen 9000)
    if (/ryzen [3579] 9\d{3}/i.test(name)) return "amd_zen5";
    // AMD Zen 4 (Ryzen 7000)
    if (/ryzen [3579] 7\d{3}/i.test(name)) return "amd_zen4";
    // AMD Zen 3 with iGPU (G suffix)
    if (/ryzen [3579] 5\d{3}g/i.test(name)) return "amd_zen3g";
    // AMD Zen 3 (Ryzen 5000)
    if (/ryzen [3579] 5\d{3}/i.test(name)) return "amd_zen3";
    // AMD Zen 2 (Ryzen 3000)
    if (/ryzen [3579] 3\d{3}/i.test(name)) return "amd_zen2";
    return "unknown";
  }

  // ─── Resolve core/thread/TDP/cache from model ─────────────────────────────
  function resolveCoreInfo(canonicalName = "", title = "") {
    const src = canonicalName || title;
    const hit = MODEL_CORE_TABLE.find(([re]) => re.test(src));
    if (hit) {
      return { cores: hit[1], threads: hit[2], tdp: hit[3], cacheL3: hit[4] };
    }
    return { cores: null, threads: null, tdp: null, cacheL3: null };
  }

  // ─── Full spec resolution ──────────────────────────────────────────────────
  function resolveCpuSpecs(canonicalName = "", title = "", rawScore = 0) {
    const src = canonicalName || title;
    const archId = detectCpuArchId(src);
    const profile = CPU_ARCH_PROFILES[archId] || CPU_ARCH_PROFILES.unknown;
    const { cores, threads, tdp, cacheL3 } = resolveCoreInfo(canonicalName, title);

    // "F" / "KF" suffix = no iGPU
    const hasF = /(?:\d|k)f\b/i.test(src);
    const igpu = profile.igpu && !hasF;
    const isX3d = /x3d\b/i.test(src);
    const cpuClass = /\b(xeon|epyc|opteron|threadripper|lga\s*(?:2011|2066|1356|1366|3647|4189|4677)|sp3|sp5|strx4|e[357]-?\d{4})\b/i.test(title || src)
      ? "server"
      : "desktop";

    // Simple feature score for CPUs (raw perf dominant + core/cache bonus)
    const coreBonus = cores >= 16 ? 5 : cores >= 12 ? 3 : cores >= 8 ? 1.5 : 0;
    const cacheBonus = cacheL3 >= 64 ? 4 : cacheL3 >= 32 ? 2 : cacheL3 >= 24 ? 1 : 0;
    const ddr5Bonus = profile.ddr && profile.ddr.includes("5") ? 2 : 0;
    const pcie5Bonus = profile.pcie === "PCIe 5.0" ? 1.5 : 0;
    const featureScore = rawScore > 0
      ? Number((rawScore * 0.80 + coreBonus + cacheBonus + ddr5Bonus + pcie5Bonus).toFixed(1))
      : 0;

    return {
      archId,
      arch: profile.arch,
      socket: profile.socket,
      node: profile.node,
      ddr: profile.ddr,
      pcie: profile.pcie,
      igpu,
      igpuNote: igpu ? profile.igpuNote : "",
      isX3d,
      cpuClass,
      efCores: profile.efCores,
      cores,
      threads,
      tdp,
      cacheL3,
      featureScore
    };
  }

  // ─── Feature filter ───────────────────────────────────────────────────────
  function matchesCpuFeatureFilter(specs, filterKey) {
    if (!filterKey || filterKey === "all") return true;
    if (!specs) return false;
    switch (filterKey) {
      case "x3d": return specs.isX3d;
      case "igpu": return specs.igpu;
      case "ddr5": return specs.ddr && specs.ddr.includes("5");
      case "pcie5": return specs.pcie === "PCIe 5.0";
      case "c8plus": return Number(specs.cores) >= 8;
      case "c12plus": return Number(specs.cores) >= 12;
      case "c16plus": return Number(specs.cores) >= 16;
      case "zen4": return specs.archId === "amd_zen4";
      case "zen5": return specs.archId === "amd_zen5";
      default: return true;
    }
  }

  App.cpuSpecs = {
    CPU_ARCH_PROFILES,
    resolveCpuSpecs,
    matchesCpuFeatureFilter
  };
})((window.App = window.App || {}));
