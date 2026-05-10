const STORAGE_KEYS = {
  cache: "weather_cache",
  favorites: "weather_favorites",
  unit: "weather_unit",
  recentCities: "weather_recent_cities"
};

const CITY_SUGGESTIONS = [
  "New York, US", "London, GB", "Tokyo, JP", "Paris, FR", "Delhi, IN", "Mumbai, IN", "Bengaluru, IN", "Chennai, IN",
  "Hyderabad, IN", "Kolkata, IN", "Pune, IN", "Jaipur, IN", "Ahmedabad, IN", "Lucknow, IN", "Kanpur, IN", "Nagpur, IN",
  "Surat, IN", "Patna, IN", "Vadodara, IN", "Bhopal, IN", "Ludhiana, IN", "Agra, IN", "Nashik, IN", "Faridabad, IN",
  "Meerut, IN", "Rajkot, IN", "Varanasi, IN", "Srinagar, IN", "Visakhapatnam, IN", "Thane, IN", "Pimpri-Chinchwad, IN",
  "Indore, IN", "Coimbatore, IN", "Vadodara, IN", "Hyderabad, IN", "Singapore, SG", "Dubai, AE", "Istanbul, TR", "Seoul, KR",
  "Bangkok, TH", "Hong Kong, HK", "Shanghai, CN", "Beijing, CN", "Moscow, RU", "Cairo, EG", "Nairobi, KE", "Johannesburg, ZA",
  "Sydney, AU", "Melbourne, AU", "Auckland, NZ", "Toronto, CA", "Vancouver, CA", "Mexico City, MX", "Sao Paulo, BR", "Buenos Aires, AR",
  "Lima, PE", "Santiago, CL", "Bogota, CO", "Madrid, ES", "Barcelona, ES", "Rome, IT", "Berlin, DE", "Munich, DE",
  "Amsterdam, NL", "Brussels, BE", "Vienna, AT", "Zurich, CH", "Stockholm, SE", "Oslo, NO", "Helsinki, FI", "Warsaw, PL"
];

const WEATHER_BACKGROUNDS = {
  clear: "linear-gradient(145deg, rgba(18, 129, 171, 0.86), rgba(244, 162, 97, 0.58))",
  clouds: "linear-gradient(145deg, rgba(62, 93, 112, 0.88), rgba(145, 167, 178, 0.62))",
  rain: "linear-gradient(145deg, rgba(20, 71, 96, 0.9), rgba(75, 126, 151, 0.7))",
  drizzle: "linear-gradient(145deg, rgba(42, 104, 129, 0.9), rgba(129, 187, 202, 0.62))",
  thunderstorm: "linear-gradient(145deg, rgba(45, 47, 73, 0.92), rgba(110, 92, 151, 0.62))",
  snow: "linear-gradient(145deg, rgba(78, 133, 158, 0.9), rgba(223, 241, 247, 0.72))",
  mist: "linear-gradient(145deg, rgba(88, 112, 123, 0.9), rgba(174, 190, 196, 0.68))"
};

class WeatherService {
  constructor() {
    this.fallbackUrl = "https://api.open-meteo.com/v1";
    this.geoFallbackUrl = "https://geocoding-api.open-meteo.com/v1";
    this.cacheDuration = 10 * 60 * 1000;
  }

  async getWeatherByCity(city) {
    const normalizedCity = city.trim();
    const cacheKey = `city:v2:${normalizedCity.toLowerCase()}`;
    const cached = this.getFromCache(cacheKey);
    if (cached) return cached;

    const location = await this.geocodeCity(normalizedCity);
    if (!location) {
      throw new Error("City not found. Check the spelling or try city plus country, like Paris France.");
    }

    return this.getFallbackWeather(location.latitude, location.longitude, location.name, location.country, cacheKey);
  }

  async getWeatherByCoords(lat, lon) {
    const cacheKey = `coords:v2:${lat.toFixed(2)},${lon.toFixed(2)}`;
    const cached = this.getFromCache(cacheKey);
    if (cached) return cached;

    return this.getFallbackWeather(lat, lon, "Current location", "", cacheKey);
  }

  async searchCities(query) {
    const normalizedQuery = query.trim();
    if (!normalizedQuery || normalizedQuery.length < 2) {
      return [];
    }

    const cacheKey = `geo:${normalizedQuery.toLowerCase()}`;
    const cached = this.getFromCache(cacheKey);
    if (cached) return cached;

    const searchName = this.citySearchName(normalizedQuery);
    const search = await this.request(`${this.geoFallbackUrl}/search?name=${encodeURIComponent(searchName)}&count=6&language=en`);
    const cities = (search.results || []).map((location) => ({
      name: location.name,
      country: location.country,
      lat: location.latitude,
      lon: location.longitude
    }));
    this.saveToCache(cacheKey, cities);
    return cities;
  }

  citySearchName(value) {
    return value
      .replace(/\s+/g, " ")
      .split(",")[0]
      .trim() || value;
  }

  citySearchQueries(value) {
    const cleaned = value.replace(/\s+/g, " ").trim();
    const withoutCommas = cleaned.replace(/,/g, " ").replace(/\s+/g, " ").trim();
    const firstPart = this.citySearchName(cleaned);
    return [...new Set([cleaned, withoutCommas, firstPart].filter(Boolean))];
  }

  async geocodeCity(city) {
    for (const query of this.citySearchQueries(city)) {
      const location = await this.geocodeWithOpenMeteo(query);
      if (location) return location;
    }

    return this.geocodeWithLocalFallback(city);
  }

  async geocodeWithOpenMeteo(query) {
    try {
      const search = await this.request(`${this.geoFallbackUrl}/search?name=${encodeURIComponent(query)}&count=10&language=en`);
      const location = this.pickBestLocation(search.results || [], query);
      if (!location) return null;

      return {
        name: location.name,
        country: location.country,
        latitude: location.latitude,
        longitude: location.longitude
      };
    } catch {
      return null;
    }
  }

  async geocodeWithLocalFallback(query) {
    try {
      const location = await this.request(`/geocode?q=${encodeURIComponent(query)}`);
      if (!Number.isFinite(location.latitude) || !Number.isFinite(location.longitude)) {
        return null;
      }
      return location;
    } catch {
      return null;
    }
  }

  pickBestLocation(locations, query) {
    if (!locations.length) return null;

    const normalizedQuery = this.normalizePlaceName(this.citySearchName(query));
    const exact = locations.find((location) => this.normalizePlaceName(location.name) === normalizedQuery);
    return exact || locations[0];
  }

  normalizePlaceName(value) {
    return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  }

  async request(url) {
    const response = await fetch(url);
    if (!response.ok) {
      const detail = response.status === 404
        ? "City not found. Check the spelling or try city plus country."
        : `Weather service error (${response.status}). Please try again.`;
      throw new Error(detail);
    }

    return response.json();
  }
  async getFallbackWeather(lat, lon, name, country, cacheKey) {
    const response = await this.request(`${this.fallbackUrl}/forecast?latitude=${lat}&longitude=${lon}&current_weather=true&daily=temperature_2m_max,temperature_2m_min,weathercode,precipitation_sum,wind_speed_10m_max&timezone=auto`);

    const current = this.normalizeOpenMeteoCurrent(response, name, country, lat, lon);
    const forecast = this.normalizeOpenMeteoForecast(response);
    const alerts = this.generateAlerts(current, forecast);
    const payload = { current, forecast, alerts };
    this.saveToCache(cacheKey, payload);
    return payload;
  }

  normalizeOpenMeteoCurrent(data, name, country, lat, lon) {
    const weatherCode = data.current_weather.weathercode;
    const description = this.describeWeatherCode(weatherCode);
    const icon = this.iconForWeatherCode(weatherCode);

    return {
      name: name || `Lat ${lat.toFixed(2)}, Lon ${lon.toFixed(2)}`,
      sys: { country: country || "" },
      weather: [{ main: this.weatherMainForCode(weatherCode), description, icon }],
      main: {
        temp: data.current_weather.temperature,
        feels_like: data.current_weather.temperature,
        humidity: null,
        pressure: null
      },
      visibility: null,
      clouds: { all: null },
      wind: { speed: data.current_weather.windspeed || 0 },
      timezone: 0,
      dt: Math.floor(new Date(data.current_weather.time).getTime() / 1000),
      coord: { lat, lon }
    };
  }

  normalizeOpenMeteoForecast(data) {
    const forecast = [];
    const dates = data.daily.time || [];
    const maxTemps = data.daily.temperature_2m_max || [];
    const minTemps = data.daily.temperature_2m_min || [];
    const weatherCodes = data.daily.weathercode || [];
    const precipitation = data.daily.precipitation_sum || [];
    const windSpeeds = data.daily.wind_speed_10m_max || [];

    for (let i = 0; i < dates.length; i += 1) {
      forecast.push({
        dt: Math.floor(new Date(dates[i]).getTime() / 1000),
        weather: [{
          main: this.weatherMainForCode(weatherCodes[i]),
          description: this.describeWeatherCode(weatherCodes[i]),
          icon: this.iconForWeatherCode(weatherCodes[i])
        }],
        main: {
          temp_max: maxTemps[i],
          temp_min: minTemps[i]
        },
        precipitation: precipitation[i] || 0,
        wind_speed: windSpeeds[i] || 0
      });
    }

    return { list: forecast };
  }

  describeWeatherCode(code) {
    const map = {
      0: "Clear sky",
      1: "Mainly clear",
      2: "Partly cloudy",
      3: "Overcast",
      45: "Fog",
      48: "Depositing rime fog",
      51: "Light drizzle",
      53: "Moderate drizzle",
      55: "Dense drizzle",
      56: "Light freezing drizzle",
      57: "Dense freezing drizzle",
      61: "Slight rain",
      63: "Moderate rain",
      65: "Heavy rain",
      66: "Light freezing rain",
      67: "Heavy freezing rain",
      71: "Slight snow fall",
      73: "Moderate snow fall",
      75: "Heavy snow fall",
      77: "Snow grains",
      80: "Slight rain showers",
      81: "Moderate rain showers",
      82: "Violent rain showers",
      85: "Slight snow showers",
      86: "Heavy snow showers",
      95: "Thunderstorm",
      96: "Thunderstorm with slight hail",
      99: "Thunderstorm with heavy hail"
    };
    return map[code] || "Light rain";
  }

  iconForWeatherCode(code) {
    if (code === 0) return "01d";
    if (code === 1) return "02d";
    if (code === 2 || code === 3) return "03d";
    if ([45, 48].includes(code)) return "50d";
    if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return "09d";
    if ([71, 73, 75, 77, 85, 86].includes(code)) return "13d";
    if ([95, 96, 99].includes(code)) return "11d";
    return "10d";
  }

  weatherMainForCode(code) {
    if (code === 0 || code === 1) return "Clear";
    if (code === 2 || code === 3) return "Clouds";
    if ([45, 48].includes(code)) return "Mist";
    if ([51, 53, 55, 56, 57].includes(code)) return "Drizzle";
    if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return "Rain";
    if ([71, 73, 75, 77, 85, 86].includes(code)) return "Snow";
    if ([95, 96, 99].includes(code)) return "Thunderstorm";
    return "Rain";
  }

  generateAlerts(current, forecast) {
    const alerts = [];
    const today = forecast.list[0];
    const weatherCode = this.weatherCodeFromIcon(current.weather[0].icon, current.weather[0].main);
    const windKmh = Math.round(current.wind.speed || 0);
    const maxWind = Math.max(windKmh, ...forecast.list.map((day) => day.wind_speed || 0));
    const maxTemp = Math.max(current.main.temp, ...forecast.list.map((day) => day.main.temp_max ?? current.main.temp));
    const minTemp = Math.min(current.main.temp, ...forecast.list.map((day) => day.main.temp_min ?? current.main.temp));
    const maxPrecipitation = Math.max(...forecast.list.map((day) => day.precipitation || 0));
    const hasStorm = forecast.list.some((day) => day.weather[0].main === "Thunderstorm") || current.weather[0].main === "Thunderstorm";
    const hasHeavyRain = maxPrecipitation >= 20 || [65, 82].includes(weatherCode);

    if (maxTemp >= 38) {
      alerts.push({
        level: "warning",
        title: "Heat warning",
        message: `Temperatures may reach ${Math.round(maxTemp)}&deg;C. Stay hydrated and avoid harsh midday sun.`
      });
    }

    if (minTemp <= 3) {
      alerts.push({
        level: "notice",
        title: "Cold conditions",
        message: `Temperatures may fall near ${Math.round(minTemp)}&deg;C. Keep warm if you are heading out.`
      });
    }

    if (maxWind >= 45) {
      alerts.push({
        level: "warning",
        title: "Strong wind",
        message: `Wind could reach ${Math.round(maxWind)} km/h. Secure loose outdoor items.`
      });
    }

    if (hasStorm) {
      alerts.push({
        level: "warning",
        title: "Thunderstorm possible",
        message: "Thunderstorms are possible in the forecast. Plan outdoor travel with care."
      });
    } else if (hasHeavyRain) {
      alerts.push({
        level: "notice",
        title: "Heavy rain possible",
        message: `Rainfall may reach ${Math.round(maxPrecipitation)} mm. Roads and low areas may get slippery.`
      });
    }

    if (!alerts.length && today) {
      alerts.push({
        level: "clear",
        title: "No major warnings",
        message: "Conditions look normal for this location right now."
      });
    }

    return alerts.slice(0, 3);
  }

  weatherCodeFromIcon(icon, main) {
    if (main === "Thunderstorm") return 95;
    if (main === "Rain") return icon === "09d" ? 65 : 61;
    return 0;
  }

  getFromCache(key) {
    const cache = this.readCache();
    const cached = cache[key];
    if (cached && Date.now() - cached.timestamp < this.cacheDuration) {
      return cached.data;
    }
    delete cache[key];
    localStorage.setItem(STORAGE_KEYS.cache, JSON.stringify(cache));
    return null;
  }

  saveToCache(key, data) {
    const cache = this.readCache();
    cache[key] = { timestamp: Date.now(), data };
    localStorage.setItem(STORAGE_KEYS.cache, JSON.stringify(cache));
  }

  readCache() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEYS.cache)) || {};
    } catch {
      return {};
    }
  }
}

class WeatherApp {
  constructor() {
    this.service = new WeatherService();
    this.unit = localStorage.getItem(STORAGE_KEYS.unit) || "celsius";
    this.lastPayload = null;
    this.currentCity = "";

    this.elements = {
      searchForm: document.getElementById("searchForm"),
      searchInput: document.getElementById("searchInput"),
      citySuggestions: document.getElementById("citySuggestions"),
      locationButton: document.getElementById("locationButton"),
      celsiusButton: document.getElementById("celsiusButton"),
      fahrenheitButton: document.getElementById("fahrenheitButton"),
      currentWeather: document.getElementById("currentWeather"),
      forecast: document.getElementById("forecast"),
      favoriteButton: document.getElementById("favoriteButton"),
      favoriteList: document.getElementById("favoriteList"),
      mapFrame: document.getElementById("mapFrame"),
      openMapLink: document.getElementById("openMapLink"),
      alertPanel: document.getElementById("alertPanel"),
      shareButton: document.getElementById("shareButton"),
      status: document.getElementById("status"),
      updatedAt: document.getElementById("updatedAt")
    };

    this.bindEvents();
    this.renderInitialState();
  }

  bindEvents() {
    this.elements.searchForm.addEventListener("submit", (event) => {
      event.preventDefault();
      this.loadCity(this.elements.searchInput.value);
    });

    this.elements.searchInput.addEventListener("input", () => this.handleAutocomplete());
    this.elements.locationButton.addEventListener("click", () => this.loadCurrentLocation());
    this.elements.openMapLink.addEventListener("click", () => this.openMap());
    this.elements.shareButton.addEventListener("click", () => this.shareWeather());
    this.elements.celsiusButton.addEventListener("click", () => this.setUnit("celsius"));
    this.elements.fahrenheitButton.addEventListener("click", () => this.setUnit("fahrenheit"));
    this.elements.favoriteButton.addEventListener("click", () => this.toggleFavorite());
  }

  renderInitialState() {
    document.body.classList.toggle("night", this.isNightTime());
    this.renderUnitButtons();
    this.renderSuggestions();
    this.renderFavorites();
    this.elements.shareButton.disabled = true;

    const recentCities = this.readList(STORAGE_KEYS.recentCities);
    if (recentCities[0]) {
      this.loadCity(recentCities[0]);
    }
  }

  async loadCity(city) {
    const trimmed = city.trim();
    if (!trimmed) return this.setStatus("Type a city name first.", true);

    this.showLoading();
    try {
      const payload = await this.service.getWeatherByCity(trimmed);
      this.currentCity = payload.current.name;
      this.lastPayload = payload;
      this.saveRecentCity(payload.current.name);
      this.elements.searchInput.value = payload.current.sys.country
        ? `${payload.current.name}, ${payload.current.sys.country}`
        : payload.current.name;
      this.renderWeather();
      this.setStatus("");
    } catch (error) {
      this.showError(error.message);
    }
  }

  handleAutocomplete() {
    clearTimeout(this.autocompleteTimer);
    this.autocompleteTimer = setTimeout(async () => {
      const query = this.elements.searchInput.value.trim();
      if (query.length < 2) {
        this.renderSuggestions();
        return;
      }

      try {
        const results = await this.service.searchCities(query);
        const cities = results.map((city) => `${city.name}, ${city.country}`);
        this.renderSuggestions(cities);
      } catch {
        this.renderSuggestions();
      }
    }, 250);
  }

  loadCurrentLocation() {
    if (!navigator.geolocation) {
      return this.showError("Location detection is not supported by this browser.");
    }

    this.showLoading("Finding your location...");
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const { latitude, longitude } = position.coords;
          const payload = await this.service.getWeatherByCoords(latitude, longitude);
          this.currentCity = payload.current.name;
          this.lastPayload = payload;
          this.saveRecentCity(payload.current.name);
          this.renderWeather();
          this.setStatus("");
        } catch (error) {
          this.showError(error.message);
        }
      },
      () => this.showError("Location permission was denied or unavailable.")
    );
  }

  setUnit(unit) {
    this.unit = unit;
    localStorage.setItem(STORAGE_KEYS.unit, unit);
    this.renderUnitButtons();
    if (this.lastPayload) this.renderWeather();
  }

  renderWeather() {
    const { current, forecast, alerts = [] } = this.lastPayload;
    const condition = current.weather[0];
    const backgroundKey = (condition.main || condition.description || "clear").toLowerCase();
    const background = WEATHER_BACKGROUNDS[backgroundKey] || WEATHER_BACKGROUNDS.clear;
    const localTime = this.formatLocalTime(current.dt, current.timezone);

    this.elements.currentWeather.innerHTML = `
      <div class="hero-weather" style="--condition-image: ${background}">
        <div class="hero-top">
          <div>
            <div class="place">${current.name}, ${current.sys.country}</div>
            <p class="condition">${condition.description}</p>
          </div>
          <img class="weather-icon" src="https://openweathermap.org/img/wn/${condition.icon}@2x.png" alt="${condition.description}">
        </div>
        <div class="hero-bottom">
          <div>
            <div class="temp">${this.formatTemp(current.main.temp)}</div>
            <p>Feels like ${this.formatTemp(current.main.feels_like)} &middot; ${localTime}</p>
          </div>
          <p>${this.windLabel(current.wind)}</p>
        </div>
      </div>
    `;

    this.renderForecast(forecast);
    this.renderMap(current.coord.lat, current.coord.lon);
    this.renderAlerts(alerts);
    this.elements.favoriteButton.disabled = false;
    this.elements.shareButton.disabled = false;
    this.elements.favoriteButton.textContent = this.isFavorite(this.currentCity) ? "Remove city" : "Save city";
    this.elements.updatedAt.textContent = `Last updated ${new Date().toLocaleString()}`;
    this.renderSuggestions();
    this.renderFavorites();
  }

  renderForecast(forecastData) {
    const days = this.groupForecastByDay(forecastData.list).slice(0, 5);
    this.elements.forecast.innerHTML = days.map((day) => {
      const date = new Date(day.dt * 1000);
      const condition = day.weather[0];
      return `
        <article class="forecast-day">
          <div class="forecast-date">${date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}</div>
          <img src="https://openweathermap.org/img/wn/${condition.icon}@2x.png" alt="${condition.description}">
          <div class="forecast-temps">
            <strong>${this.formatTemp(day.main.temp_max)}</strong>
            <span>${this.formatTemp(day.main.temp_min)}</span>
          </div>
          <p class="condition">${condition.description}</p>
        </article>
      `;
    }).join("");
  }

  groupForecastByDay(list) {
    const grouped = new Map();
    list.forEach((item) => {
      const key = new Date(item.dt * 1000).toDateString();
      const current = grouped.get(key);
      if (!current || Math.abs(new Date(item.dt * 1000).getHours() - 12) < Math.abs(new Date(current.dt * 1000).getHours() - 12)) {
        grouped.set(key, item);
      }
    });
    return Array.from(grouped.values());
  }

  toggleFavorite() {
    if (!this.currentCity) return;
    const favorites = this.readList(STORAGE_KEYS.favorites);
    const exists = favorites.some((city) => city.toLowerCase() === this.currentCity.toLowerCase());
    const next = exists
      ? favorites.filter((city) => city.toLowerCase() !== this.currentCity.toLowerCase())
      : [this.currentCity, ...favorites].slice(0, 8);
    localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(next));
    this.renderFavorites();
    this.elements.favoriteButton.textContent = exists ? "Save city" : "Remove city";
  }

  renderFavorites() {
    const favorites = this.readList(STORAGE_KEYS.favorites);
    this.elements.favoriteList.innerHTML = favorites.length
      ? favorites.map((city) => `<button class="favorite-chip" type="button" data-city="${city}">${city}</button>`).join("")
      : `<p class="muted">No saved cities yet.</p>`;

    this.elements.favoriteList.querySelectorAll("button").forEach((button) => {
      button.addEventListener("click", () => {
        this.elements.searchInput.value = button.dataset.city;
        this.loadCity(button.dataset.city);
      });
    });
  }

  renderSuggestions(suggestedCities = []) {
    const cities = [...new Set([...suggestedCities, ...this.readList(STORAGE_KEYS.recentCities), ...CITY_SUGGESTIONS])];
    this.elements.citySuggestions.innerHTML = cities.map((city) => `<option value="${city}"></option>`).join("");
  }

  saveRecentCity(city) {
    const recent = this.readList(STORAGE_KEYS.recentCities)
      .filter((item) => item.toLowerCase() !== city.toLowerCase());
    localStorage.setItem(STORAGE_KEYS.recentCities, JSON.stringify([city, ...recent].slice(0, 8)));
  }

  showLoading(message = "Loading weather data...") {
    this.elements.currentWeather.innerHTML = `
      <div class="loading-state">
        <div class="loader" aria-hidden="true"></div>
        <p>${message}</p>
      </div>
    `;
    this.elements.forecast.innerHTML = "";
    this.elements.mapFrame.src = "";
    this.elements.openMapLink.disabled = true;
    this.elements.alertPanel.innerHTML = `<p class="muted">Checking local warnings...</p>`;
    this.elements.shareButton.disabled = true;
    this.setStatus(message);
  }

  showError(message) {
    this.elements.currentWeather.innerHTML = `
      <div class="error-state">
        <span aria-hidden="true">&#9888;</span>
        <p>${message}</p>
        <button class="retry-button" type="button">Try again</button>
      </div>
    `;
    this.elements.currentWeather.querySelector("button").addEventListener("click", () => {
      if (this.elements.searchInput.value.trim()) this.loadCity(this.elements.searchInput.value);
    });
    this.elements.forecast.innerHTML = "";
    this.elements.mapFrame.src = "";
    this.elements.openMapLink.disabled = true;
    this.elements.alertPanel.innerHTML = `<p class="muted">Warnings unavailable until weather loads.</p>`;
    this.elements.shareButton.disabled = true;
    this.setStatus(message, true);
  }

  setStatus(message, isError = false) {
    this.elements.status.textContent = message;
    this.elements.status.classList.toggle("error", isError);
  }

  renderUnitButtons() {
    this.elements.celsiusButton.classList.toggle("active", this.unit === "celsius");
    this.elements.fahrenheitButton.classList.toggle("active", this.unit === "fahrenheit");
  }

  formatTemp(celsius) {
    const value = this.unit === "celsius" ? celsius : (celsius * 9 / 5) + 32;
    return `${Math.round(value)}&deg;${this.unit === "celsius" ? "C" : "F"}`;
  }

  windLabel(wind) {
    const speedKmh = Math.round(wind.speed || 0);
    return `Wind ${speedKmh} km/h`;
  }

  renderAlerts(alerts = []) {
    const items = alerts.length ? alerts : [{
      level: "clear",
      title: "No major warnings",
      message: "Conditions look normal for this location right now."
    }];

    this.elements.alertPanel.innerHTML = items.map((alert) => `
      <article class="alert-card ${alert.level}">
        <strong>${alert.title}</strong>
        <p>${alert.message}</p>
      </article>
    `).join("");
  }

  renderMap(lat, lon) {
    this.elements.mapFrame.src = this.getMapUrl(lat, lon, true);
    this.elements.openMapLink.disabled = false;
  }

  getMapUrl(lat, lon, embed = false) {
    if (embed) {
      const delta = 0.45;
      const left = lon - delta;
      const right = lon + delta;
      const top = lat + delta;
      const bottom = lat - delta;
      return `https://www.openstreetmap.org/export/embed.html?bbox=${left}%2C${bottom}%2C${right}%2C${top}&layer=mapnik&marker=${lat}%2C${lon}`;
    }

    return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=10/${lat}/${lon}`;
  }

  openMap() {
    if (!this.lastPayload) return;
    const { lat, lon } = this.lastPayload.current.coord;
    window.open(this.getMapUrl(lat, lon, false), "_blank");
  }

  async shareWeather() {
    if (!this.lastPayload) return;

    const { current, forecast, alerts = [] } = this.lastPayload;
    const place = current.sys.country ? `${current.name}, ${current.sys.country}` : current.name;
    const forecastText = forecast.list.slice(0, 3).map((item) => {
      const label = new Date(item.dt * 1000).toLocaleDateString("en-US", { weekday: "short" });
      return `${label}: ${this.formatTemp(item.main.temp_max)} / ${this.formatTemp(item.main.temp_min)}`;
    }).join("; ");
    const warningText = alerts.length ? ` Warning: ${alerts[0].title}.` : "";
    const text = `${place}: ${current.weather[0].description}, ${this.formatTemp(current.main.temp)}, ${this.windLabel(current.wind)}.${warningText} Forecast: ${forecastText}.`;

    try {
      if (navigator.share) {
        await navigator.share({ title: `Weather for ${place}`, text });
        this.setStatus("Weather shared.");
        return;
      }

      await navigator.clipboard.writeText(text);
      this.setStatus("Weather summary copied to clipboard.");
    } catch {
      this.setStatus("Unable to share right now.", true);
    }
  }

  formatLocalTime(timestamp, timezoneOffset) {
    const date = new Date((timestamp + timezoneOffset) * 1000);
    return `${date.getUTCHours().toString().padStart(2, "0")}:${date.getUTCMinutes().toString().padStart(2, "0")} local`;
  }

  isNightTime() {
    const hour = new Date().getHours();
    return hour < 6 || hour >= 18;
  }

  isFavorite(city) {
    return this.readList(STORAGE_KEYS.favorites).some((item) => item.toLowerCase() === city.toLowerCase());
  }

  readList(key) {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return Array.isArray(value) ? value : [];
    } catch {
      return [];
    }
  }
}

document.addEventListener("DOMContentLoaded", () => new WeatherApp());
