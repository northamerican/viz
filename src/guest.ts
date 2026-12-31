import { createApp } from "vue";
import ui from "@nuxt/ui/vue-plugin";
import "./style.css";
import Guest from "./components/Guest.vue";

createApp(Guest).use(ui).mount("#app");
