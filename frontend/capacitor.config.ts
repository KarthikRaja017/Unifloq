import type { CapacitorConfig } from "@capacitor/cli";
const config: CapacitorConfig = {
  appId: "com.orynez.unifloq",
  appName: "Unifloq",
  webDir: "out",
  server: { androidScheme: "https" },
  plugins: {
    PushNotifications: { presentationOptions: ["badge", "sound", "alert"] },
    LocalNotifications: { smallIcon: "ic_stat_icon_config_sample", iconColor: "#7c3aed" },
  },
};
export default config;
