// Derlenen sayfa şablonunu web sunucusunun belge kökünden (dist/public) çıkarır.
// Barındırma paneli belge kökündeki index.html dosyasını Node'a sormadan doğrudan
// sunar; o zaman ana sayfa sayfaya özel başlık ve içerik olmadan giderdi.
import { renameSync } from "node:fs";
renameSync("dist/public/index.html", "dist/template.html");
