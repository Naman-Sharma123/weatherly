window.WeatherStorage = {
  readList(key) {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return Array.isArray(value) ? value : [];
    } catch {
      return [];
    }
  },

  writeList(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }
};

