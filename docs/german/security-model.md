# Sicherheitsmodell

## Bedrohungsmodell und Vertrauensannahmen

- **Schlüssel und Aussage.** Eine Ed25519-Signatur weist den Schlüssel aus, der das Commit-Manifest signiert hat, und macht Änderungen an den signierten Bytes erkennbar. Die Zuordnung des Schlüssels zu einer Person oder einem Agenten muss unabhängig belegt sein. Wer den privaten Schlüssel kontrolliert, kann falsche Angaben zu Beiträgen oder Prüfungen signieren.
- **Verankerung und Zeit.** Ein finalisierter Solana-Eintrag enthält die Aussage eines Maintainers und den Ausführungsslot. Mit gültiger Signatur und Merkle-Nachweis lässt sich belegen, dass der zugehörige signierte Eintrag spätestens in diesem Slot existierte. Die Netzwerkzeit ist näherungsweise bekannt. Die lokale Signaturzeit gibt der Signierende an.
- **Prüfumfang.** Das Programm speichert die Merkle-Wurzel und die gemeldeten Werte. Für den Inklusionsnachweis sind Einträge und Beweise erforderlich, für den Artefakt-Hash die Binärdatei. Der tatsächliche KI-Anteil lässt sich nur anhand von Belegen aus dem Entwicklungsprozess unabhängig überprüfen.
- **Berechtigung und Widerruf.** Die Prüfung vertraut auf das erwartete Netzwerk, die Programm-ID, die Upgrade-Regeln, die Repository-Administration und die Maintainer-Schlüssel. In Version 0.1 genügt ein registrierter, nicht widerrufener Maintainer. Der Widerruf sperrt den Schlüssel für künftige Anker im Repository. Einträge, die erstmals im Widerrufsslot oder später verankert wurden, benötigen einen unabhängigen Beleg ihrer Aufnahme vor dem Widerruf.
- **Git-Veröffentlichung.** Der lokale Hook prüft Pfadnamen in der gesamten zu übertragenden Historie, einschließlich später gelöschter Dateien. Der Schutz setzt voraus, dass der Hook installiert und ausgeführt wird. Geheimnisse unter unerwarteten Dateinamen können unentdeckt bleiben.

Die [Spezifikation der Upgrade-Sperre](upgrade-guard.md) beschreibt die Vertrauensannahmen und den Wiederherstellungsablauf, wenn ein Programm die Upgrade-Berechtigung an die geplante Sperre überträgt.
