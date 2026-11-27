(function (App) {
  "use strict";

  // Architecture capability profiles keyed by id
  const ARCH_PROFILES = {
    nvidia_blackwell: {
      arch: "Blackwell",
      vramType: "GDDR7",
      dlss: "DLSS 5 + 4.5",
      frameGen: "MFG 6x / Dyn",
      rtGen: "4th-Gen RT",
      rtFactor: 1.08,
      fp8: "FP8 Native (5th Tensor)",
      fp8Short: "FP8 5th-Gen",
      fp8Native: true,
      fp8Tier: 2,
      hasDlss: true,
      hasDlss5: true,
      hasMfg: true,
      hasFrameGen: true,
      hasRt: true
    },
    nvidia_ada: {
      arch: "Ada Lovelace",
      dlss: "DLSS 4.5 (SR/RR)",
      frameGen: "FG 2x",
      rtGen: "3rd-Gen RT",
      rtFactor: 1.0,
      fp8: "FP8 Native (4th Tensor)",
      fp8Short: "FP8 4th-Gen",
      fp8Native: true,
      fp8Tier: 1,
      hasDlss: true,
      hasDlss5: false,
      hasMfg: false,
      hasFrameGen: true,
      hasRt: true
    },
    nvidia_ampere: {
      arch: "Ampere",
      dlss: "DLSS SR/RR",
      frameGen: "No DLSS FG",
      rtGen: "2nd-Gen RT",
      rtFactor: 0.78,
      fp8: "No (FP16/INT8)",
      fp8Short: "No FP8",
      fp8Native: false,
      fp8Tier: 0,
      hasDlss: true,
      hasDlss5: false,
      hasMfg: false,
      hasFrameGen: false,
      hasRt: true
    },
    nvidia_turing: {
      arch: "Turing",
      dlss: "DLSS SR/RR",
      frameGen: "No DLSS FG",
      rtGen: "1st-Gen RT",
      rtFactor: 0.58,
      fp8: "No (FP16/INT8)",
      fp8Short: "No FP8",
      fp8Native: false,
      fp8Tier: 0,
      hasDlss: true,
      hasDlss5: false,
      hasMfg: false,
      hasFrameGen: false,
      hasRt: true
    },
    nvidia_gtx: {
      arch: "GTX Legacy",
      dlss: "None (FSR/XeSS)",
      frameGen: "None",
      rtGen: "No HW RT",
      rtFactor: 0,
      fp8: "No",
      fp8Short: "No FP8",
      fp8Native: false,
      fp8Tier: 0,
      hasDlss: false,
      hasDlss5: false,
      hasMfg: false,
      hasFrameGen: false,
      hasRt: false
    },
    amd_rdna4: {
      arch: "RDNA 4",
      vramType: "GDDR6",
      dlss: "FSR 4 (ML)",
      frameGen: "FSR 4 FG",
      rtGen: "3rd-Gen RT",
      rtFactor: 0.85,
      fp8: "FP8 Native (WMMA)",
      fp8Short: "FP8 WMMA",
      fp8Native: true,
      fp8Tier: 1,
      hasDlss: false,
      hasDlss5: false,
      hasMfg: false,
      hasFrameGen: true,
      hasRt: true
    },
    amd_rdna3: {
      arch: "RDNA 3",
      vramType: "GDDR6",
      dlss: "FSR 3.1",
      frameGen: "FSR 3 FG / AFMF",
      rtGen: "2nd-Gen RT",
      rtFactor: 0.58,
      fp8: "No (FP16/INT8)",
      fp8Short: "No FP8",
      fp8Native: false,
      fp8Tier: 0,
      hasDlss: false,
      hasDlss5: false,
      hasMfg: false,
      hasFrameGen: true,
      hasRt: true
    },
    amd_rdna2: {
      arch: "RDNA 2",
      vramType: "GDDR6",
      dlss: "FSR 3",
      frameGen: "FSR 3 FG / AFMF",
      rtGen: "1st-Gen RT",
      rtFactor: 0.38,
      fp8: "No",
      fp8Short: "No FP8",
      fp8Native: false,
      fp8Tier: 0,
      hasDlss: false,
      hasDlss5: false,
      hasMfg: false,
      hasFrameGen: true,
      hasRt: true
    },
    amd_legacy: {
      arch: "RDNA 1 / Polaris",
      vramType: "GDDR6 / GDDR5",
      dlss: "FSR 2/3",
      frameGen: "AFMF / FSR 3",
      rtGen: "No HW RT",
      rtFactor: 0,
      fp8: "No",
      fp8Short: "No FP8",
      fp8Native: false,
      fp8Tier: 0,
      hasDlss: false,
      hasDlss5: false,
      hasMfg: false,
      hasFrameGen: true,
      hasRt: false
    },
    intel_arc_b: {
      arch: "Battlemage",
      vramType: "GDDR6",
      dlss: "XeSS 2",
      frameGen: "XeSS FG",
      rtGen: "2nd-Gen Xe RT",
      rtFactor: 0.78,
      fp8: "XMX (INT8/BF16)",
      fp8Short: "XMX",
      fp8Native: false,
      fp8Tier: 0,
      hasDlss: false,
      hasDlss5: false,
      hasMfg: false,
      hasFrameGen: true,
      hasRt: true
    },
    intel_arc_a: {
      arch: "Alchemist",
      vramType: "GDDR6",
      dlss: "XeSS",
      frameGen: "XeSS FG",
      rtGen: "1st-Gen Xe RT",
      rtFactor: 0.65,
      fp8: "XMX (INT8/BF16)",
      fp8Short: "XMX",
      fp8Native: false,
      fp8Tier: 0,
      hasDlss: false,
      hasDlss5: false,
      hasMfg: false,
      hasFrameGen: true,
      hasRt: true
    },
    unknown: {
      arch: "Unknown",
      dlss: "—",
      frameGen: "—",
      rtGen: "—",
      rtFactor: 0,
      fp8: "—",
      fp8Short: "—",
      fp8Native: false,
      fp8Tier: 0,
      hasDlss: false,
      hasDlss5: false,
      hasMfg: false,
      hasFrameGen: false,
      hasRt: false
    }
  };

  // Verified reference VRAM capacities & memory types by model slug
  const MODEL_VRAM_TABLE = [
    [/rtx\s*5090/i, 32, "GDDR7"],
    [/rtx\s*5080/i, 16, "GDDR7"],
    [/rtx\s*5070\s*ti/i, 16, "GDDR7"],
    [/rtx\s*5070/i, 12, "GDDR7"],
    [/rtx\s*5060\s*ti/i, 16, "GDDR7", "8/16"],
    [/rtx\s*5060/i, 8, "GDDR7"],
    [/rtx\s*5050/i, 8, ""],
    [/rtx\s*4090/i, 24, "GDDR6X"],
    [/rtx\s*4080/i, 16, "GDDR6X"],
    [/rtx\s*4070\s*ti\s*super/i, 16, "GDDR6X"],
    [/rtx\s*4070/i, 12, "GDDR6X"],
    [/rtx\s*4060\s*ti/i, 8, "GDDR6", "8/16"],
    [/rtx\s*4060/i, 8, "GDDR6"],
    [/rtx\s*3090/i, 24, "GDDR6X"],
    [/rtx\s*3080\s*ti/i, 12, "GDDR6X"],
    [/rtx\s*3080/i, 10, "GDDR6X", "10/12"],
    [/rtx\s*3070\s*ti/i, 8, "GDDR6X"],
    [/rtx\s*3070/i, 8, "GDDR6"],
    [/rtx\s*3060\s*ti/i, 8, "GDDR6"],
    [/rtx\s*3060/i, 12, "GDDR6", "8/12"],
    [/rtx\s*3050/i, 8, "GDDR6", "6/8"],
    [/rtx\s*2080\s*ti/i, 11, "GDDR6"],
    [/rtx\s*20(80|70)|rtx\s*2060\s*super/i, 8, "GDDR6"],
    [/rtx\s*2060/i, 6, "GDDR6"],
    [/gtx\s*1660/i, 6, "GDDR6/5"],
    [/gtx\s*1650/i, 4, "GDDR6/5"],
    [/gtx\s*1080\s*ti/i, 11, "GDDR5X"],
    [/gtx\s*10(80|70)/i, 8, "GDDR5"],
    [/gtx\s*1060/i, 6, "GDDR5", "3/6"],
    [/gtx\s*1050\s*ti/i, 4, "GDDR5"],
    [/gtx\s*1050/i, 2, "GDDR5"],
    [/rx\s*9070/i, 16, "GDDR6"],
    [/rx\s*9060\s*xt/i, 16, "GDDR6", "8/16"],
    [/rx\s*7900\s*xtx/i, 24, "GDDR6"],
    [/rx\s*7900\s*xt/i, 20, "GDDR6"],
    [/rx\s*(7900\s*gre|7800\s*xt|7600\s*xt)/i, 16, "GDDR6"],
    [/rx\s*7700\s*xt/i, 12, "GDDR6"],
    [/rx\s*7600/i, 8, "GDDR6"],
    [/rx\s*6(950|900|800)/i, 16, "GDDR6"],
    [/rx\s*67[05]0\s*xt/i, 12, "GDDR6"],
    [/rx\s*6700/i, 10, "GDDR6"],
    [/rx\s*66[05]0/i, 8, "GDDR6"],
    [/rx\s*6500\s*xt/i, 4, "GDDR6"],
    [/rx\s*5700/i, 8, "GDDR6"],
    [/rx\s*5600\s*xt/i, 6, "GDDR6"],
    [/rx\s*(590|580|570|480)/i, 8, "GDDR5", "4/8"],
    [/arc\s*b580/i, 12, "GDDR6"],
    [/arc\s*b570/i, 10, "GDDR6"],
    [/arc\s*a770/i, 16, "GDDR6", "8/16"],
    [/arc\s*a750/i, 8, "GDDR6"]
  ];

  function detectArchId(name = "") {
    if (/rtx\s*50\d{2}/i.test(name)) return "nvidia_blackwell";
    if (/rtx\s*40\d{2}/i.test(name)) return "nvidia_ada";
    if (/rtx\s*30\d{2}/i.test(name)) return "nvidia_ampere";
    if (/rtx\s*20\d{2}/i.test(name)) return "nvidia_turing";
    if (/gtx\s*\d{3,4}/i.test(name)) return "nvidia_gtx";
    if (/rx\s*90\d{2}/i.test(name)) return "amd_rdna4";
    if (/rx\s*7\d{3}/i.test(name)) return "amd_rdna3";
    if (/rx\s*6\d{3}/i.test(name)) return "amd_rdna2";
    if (/rx\s*(5\d{3}|[45]\d{2})/i.test(name)) return "amd_legacy";
    if (/arc\s*b\d{3}/i.test(name)) return "intel_arc_b";
    if (/arc\s*a\d{3}/i.test(name)) return "intel_arc_a";
    return "unknown";
  }

  function parseVramFromTitle(title = "") {
    const m = String(title).match(/\b(2|3|4|6|8|10|11|12|16|20|24|32)\s*(?:gb|гб|g)\b/i);
    return m ? Number(m[1]) : null;
  }

  function resolveVram(canonicalName = "", title = "", aiMeta = null) {
    const titleGb = parseVramFromTitle(title);
    const aiGb = Number(aiMeta?.vramGb) > 0 ? Number(aiMeta.vramGb) : null;
    const hit = MODEL_VRAM_TABLE.find(([re]) => re.test(canonicalName)) || MODEL_VRAM_TABLE.find(([re]) => re.test(title));

    const vramType = hit?.[2] || "";
    if (titleGb) {
      return { vramGb: titleGb, vramDisplay: `${titleGb} GB${vramType ? ` ${vramType}` : ""}`, vramType, fromTitle: true };
    }
    if (aiGb) {
      return { vramGb: aiGb, vramDisplay: `${aiGb} GB${vramType ? ` ${vramType}` : ""}`, vramType, fromTitle: false };
    }
    if (hit) {
      const disp = hit[3] ? `${hit[3]} GB` : `${hit[1]} GB`;
      return { vramGb: hit[1], vramDisplay: `${disp}${vramType ? ` ${vramType}` : ""}`, vramType, fromTitle: false };
    }
    return { vramGb: null, vramDisplay: null, vramType: "", fromTitle: false };
  }

  function resolveSpecs(canonicalName = "", title = "", rawScore = 0, aiMeta = null) {
    const archId = detectArchId(canonicalName || title);
    const profile = ARCH_PROFILES[archId] || ARCH_PROFILES.unknown;
    const vram = resolveVram(canonicalName, title, aiMeta);

    const rtScore = rawScore > 0 && profile.rtFactor > 0
      ? Number((rawScore * profile.rtFactor).toFixed(1))
      : 0;

    // Raw performance dominant, boosted by FP8 native, DLSS 5, FrameGen, RT, and VRAM
    const vramBonus = vram.vramGb >= 16 ? 3 : vram.vramGb >= 12 ? 1.5 : 0;
    const featureScore = rawScore > 0
      ? Number((
          rawScore * 0.65 +
          rtScore * 0.20 +
          profile.fp8Tier * 7 +
          (profile.hasDlss5 ? 6 : 0) +
          (profile.hasMfg ? 4 : profile.hasFrameGen ? 2 : 0) +
          (profile.hasDlss ? 2 : 0) +
          vramBonus
        ).toFixed(1))
      : 0;

    return {
      archId,
      arch: profile.arch,
      vramGb: vram.vramGb,
      vramDisplay: vram.vramDisplay || "—",
      vramType: vram.vramType || profile.vramType || "",
      dlss: profile.dlss,
      frameGen: profile.frameGen,
      rtGen: profile.rtGen,
      rtScore,
      fp8: profile.fp8,
      fp8Short: profile.fp8Short,
      fp8Native: profile.fp8Native,
      fp8Tier: profile.fp8Tier,
      hasDlss: profile.hasDlss,
      hasDlss5: profile.hasDlss5,
      hasMfg: profile.hasMfg,
      hasFrameGen: profile.hasFrameGen,
      hasRt: profile.hasRt,
      featureScore
    };
  }

  function matchesFeatureFilter(specs, filterKey) {
    if (!filterKey || filterKey === "all") return true;
    if (!specs) return false;
    switch (filterKey) {
      case "fp8": return specs.fp8Native;
      case "dlss5": return specs.hasDlss5;
      case "dlss": return specs.hasDlss;
      case "fg": return specs.hasFrameGen;
      case "rt": return specs.hasRt;
      case "vram12": return Number(specs.vramGb) >= 12;
      case "vram16": return Number(specs.vramGb) >= 16;
      default: return true;
    }
  }

  App.gpuSpecs = {
    ARCH_PROFILES,
    parseVramFromTitle,
    resolveSpecs,
    matchesFeatureFilter
  };
})((window.App = window.App || {}));
