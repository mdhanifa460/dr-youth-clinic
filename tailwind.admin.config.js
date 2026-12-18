/** @type {import('tailwindcss').Config} */
// Utilities for the Admin screens only (loaded by app/admin/admin-utilities.css).
// It scans the whole app, not just app/admin: Admin also renders shared
// components, and generating every utility here keeps their order intact
// (for example, "hidden md:flex" still resolves the same way inside Admin).
const base = require('./tailwind.config.js');

module.exports = {
  ...base,
  content: ['./app/**/*.{js,ts,jsx,tsx}'],
};
