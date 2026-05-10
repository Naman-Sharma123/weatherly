const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");

const PORT = 5000;
const ROOT = __dirname;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

const server = http.createServer((request, response) => {
  const requestUrl = new URL(request.url, `http://localhost:${PORT}`);

  if (requestUrl.pathname === "/geocode") {
    const query = requestUrl.searchParams.get("q") || "";
    if (!query.trim()) {
      response.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "Missing city query" }));
      return;
    }

    geocodeCity(query, response);
    return;
  }

  const requestedPath = requestUrl.pathname === "/" ? "/index.html" : requestUrl.pathname;
  const filePath = path.normalize(path.join(ROOT, requestedPath));

  if (!filePath.startsWith(ROOT)) {
    response.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Not found");
      return;
    }

    const contentType = MIME_TYPES[path.extname(filePath)] || "application/octet-stream";
    response.writeHead(200, { "Content-Type": contentType });
    response.end(content);
  });
});

function geocodeCity(query, response) {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", query);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "1");
  url.searchParams.set("addressdetails", "1");

  const upstreamRequest = https.get(url, {
    headers: {
      "User-Agent": "WeatherDashboardLocal/1.0"
    }
  }, (upstreamResponse) => {
    let body = "";

    upstreamResponse.setEncoding("utf8");
    upstreamResponse.on("data", (chunk) => {
      body += chunk;
    });
    upstreamResponse.on("end", () => {
      if (upstreamResponse.statusCode < 200 || upstreamResponse.statusCode >= 300) {
        response.writeHead(502, { "Content-Type": "application/json; charset=utf-8" });
        response.end(JSON.stringify({ error: "Geocoding service unavailable" }));
        return;
      }

      try {
        const results = JSON.parse(body);
        const place = Array.isArray(results) ? results[0] : null;
        if (!place) {
          response.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
          response.end(JSON.stringify({ error: "City not found" }));
          return;
        }

        const address = place.address || {};
        const name = address.city || address.town || address.village || address.municipality || place.name || query;
        const country = address.country || "";
        response.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        response.end(JSON.stringify({
          name,
          country,
          latitude: Number(place.lat),
          longitude: Number(place.lon)
        }));
      } catch {
        response.writeHead(502, { "Content-Type": "application/json; charset=utf-8" });
        response.end(JSON.stringify({ error: "Invalid geocoding response" }));
      }
    });
  });

  upstreamRequest.on("error", () => {
    response.writeHead(502, { "Content-Type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ error: "Geocoding service unavailable" }));
  });

  upstreamRequest.setTimeout(8000, () => {
    upstreamRequest.destroy();
    response.writeHead(504, { "Content-Type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ error: "Geocoding service timed out" }));
  });
}

server.listen(PORT, () => {
  console.log(`Weather Dashboard running at http://localhost:${PORT}`);
});
