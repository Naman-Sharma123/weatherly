# Weatherly

Weatherly is a responsive weather application with city search, current conditions, a 5-day forecast, favorites, temperature conversion, location detection, map view, alerts, and sharing.

## Features

- Current weather conditions
- 5-day weather forecast
- City search with autocomplete
- Celsius/Fahrenheit conversion
- Favorite cities storage
- Location detection
- Location map with full-map option
- Weather alerts and warnings
- Share weather summary
- Responsive design
- Error handling and loading states

## Setup Instructions

1. Clone the repository.
2. Open `index.html` in a browser, or run the local Node server:

   ```bash
   npm start
   ```

3. Visit `http://localhost:5000` when using the local server.

## API Used

- Open-Meteo API for current weather and forecast data.
- Open-Meteo Geocoding API for city search.
- OpenStreetMap/Nominatim fallback geocoding through the local server.
- OpenStreetMap for the embedded location map.

The submission prompt references OpenWeatherMap. An `.env.example` file is included for that format, but this final app uses Open-Meteo so it can run without requiring users to paste an API key.

## Project Structure

```text
week4-weather-app/
|-- index.html
|-- css/
|   |-- style.css
|   |-- weather-icons.css
|   `-- responsive.css
|-- js/
|   |-- app.js
|   |-- weatherService.js
|   |-- ui.js
|   |-- storage.js
|   `-- config.js
|-- assets/
|   |-- icons/
|   `-- images/
|-- README.md
|-- .env.example
`-- .gitignore
```

## Quality Standards Checklist

- [x] Current weather works
- [x] 5-day forecast works
- [x] City search and autocomplete are included
- [x] Celsius/Fahrenheit conversion works
- [x] Favorite cities are saved in local storage
- [x] Responsive design is included
- [x] Loading and error states are included
- [x] Location detection is included
- [x] Weather alerts and warnings are included
- [x] Share functionality is included
- [x] Required folder structure is included

