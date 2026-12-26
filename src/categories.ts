export const categoryIds = ["robotics", "software", "in-progress"] as const;
export type CategoryId = (typeof categoryIds)[number];

interface Category {
  title: string;
  intro: string;
}

// Each category is a page at /<id>/ and an entry in the main menu.
export const categories: Record<CategoryId, Category> = {
  robotics: {
    title: "Robotics",
    intro: "Vehicles, warehouse cells and small robots, from the wiring to the data they produce.",
  },
  software: {
    title: "Software and AI",
    intro: "Scheduling tools, a machine learning experiment, and apps built on the Claude API.",
  },
  "in-progress": {
    title: "In progress",
    intro: "What I am building now. These projects are unfinished and still changing.",
  },
};
