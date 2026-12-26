export default function robots() {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/studios", "/privacy", "/terms"],
        disallow: [
          "/profile",
          "/my-bookings",
          "/my-listings",
          "/saved-studios",
          "/add-studio",
          "/studios/edit/",
        ],
      },
    ],
  };
}
