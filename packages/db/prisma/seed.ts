import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("🌱 Seeding database…\n");

  // Create a system user for default presets
  const systemUser = await prisma.user.upsert({
    where: { email: "system@imageartplatform.local" },
    update: {},
    create: {
      email: "system@imageartplatform.local",
      name: "System",
    },
  });

  // Create default style presets
  const presets = [
    {
      name: "Classic Grid",
      description:
        "Black squares on white background, sized by brightness. Clean and bold.",
      style: "GRID" as const,
      params: {
        gridSize: 10,
        contrast: 1.0,
        brightness: 1.0,
        backgroundColor: "#ffffff",
        fillColor: "#000000",
      },
      isPublic: true,
    },
    {
      name: "Fine Grid",
      description:
        "Smaller grid cells for more detail. Best for high-res portraits.",
      style: "GRID" as const,
      params: {
        gridSize: 5,
        contrast: 1.2,
        brightness: 1.0,
        backgroundColor: "#ffffff",
        fillColor: "#000000",
      },
      isPublic: true,
    },
    {
      name: "Bold Grid",
      description:
        "Large grid cells for a pixel art poster effect.",
      style: "GRID" as const,
      params: {
        gridSize: 20,
        contrast: 1.4,
        brightness: 1.0,
        backgroundColor: "#ffffff",
        fillColor: "#000000",
      },
      isPublic: true,
    },
    {
      name: "Classic Halftone",
      description:
        "Newspaper-style dots. Darker areas get larger dots.",
      style: "HALFTONE" as const,
      params: {
        dotSpacing: 8,
        maxRadius: 4,
        contrast: 1.0,
        brightness: 1.0,
        backgroundColor: "#ffffff",
        dotColor: "#000000",
      },
      isPublic: true,
    },
    {
      name: "Fine Halftone",
      description:
        "Tightly spaced dots for detailed reproduction.",
      style: "HALFTONE" as const,
      params: {
        dotSpacing: 5,
        maxRadius: 2.5,
        contrast: 1.2,
        brightness: 1.0,
        backgroundColor: "#ffffff",
        dotColor: "#000000",
      },
      isPublic: true,
    },
    {
      name: "Pop Art Halftone",
      description:
        "High-contrast large dots. Bold pop art look.",
      style: "HALFTONE" as const,
      params: {
        dotSpacing: 12,
        maxRadius: 6,
        contrast: 1.6,
        brightness: 1.0,
        backgroundColor: "#ffffff",
        dotColor: "#000000",
      },
      isPublic: true,
    },
  ];

  for (const preset of presets) {
    await prisma.stylePreset.upsert({
      where: {
        id: `preset-${preset.name.toLowerCase().replace(/\s+/g, "-")}`,
      },
      update: { ...preset, userId: systemUser.id },
      create: {
        id: `preset-${preset.name.toLowerCase().replace(/\s+/g, "-")}`,
        ...preset,
        userId: systemUser.id,
      },
    });
    console.log(`   ✅ ${preset.name}`);
  }

  console.log("\n✨ Seeding complete.");
}

main()
  .catch((e) => {
    console.error("❌ Seed error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
