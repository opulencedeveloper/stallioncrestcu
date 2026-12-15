import Axios from "axios";

// The one axios instance (CONVENTIONS.md §11). Same-origin only: cookies go
// with every request; tokens never pass through JavaScript.
const axios = Axios.create({
  timeout: 12_000,
  withCredentials: true,
  headers: { Accept: "application/json" },
});

export default axios;
