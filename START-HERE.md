# Start Sinkur on your computer

## Before you start
Install Docker Desktop (Docker Compose v2 is required) and start it. You do not need Node.js, a separate database, an AI key, or an account with Sinkur to use this local package. The first startup uses the internet to download the app's runtime dependencies.

1. Extract the ZIP to a folder.
2. On Windows, double-click **Start-Sinkur.cmd**. On macOS/Linux open Terminal in that folder and run `./start-sinkur.sh`. Alternatively run `docker compose -f docker-compose.local.yml up --build --wait -d`.
3. The launcher opens the setup wizard at **http://localhost:3000/setup** once Sinkur and its database are ready.
4. Choose **Import email files** or **Connect email via IMAP**. Exported .eml messages, text-based PDF work orders/receipts and text files are supported. The mailbox option connects using TLS and an app password to read the most recent 50 messages in your selected folder. It does not send mail, mark it read or store the supplied password.
5. Review the proposed customer names and contact information; select only actual clients and confirm. Sinkur adds them to Customers and links matching records instead of duplicating exact name/contact matches.
6. Select **Open Sinkur dashboard**. Subsequent launches open the original dashboard. Open **Project inbox** for the same imported work orders, receipt register and confirmed progress; review the suggested fields before confirming.

Try the synthetic sample files in `examples/email-workspace/` before importing actual email. If your provider does not allow password-based IMAP, use exported messages for now. Image-only receipts or scanned PDFs may require manual transcription.

## Local storage and restart

Your database stays in the Docker volume. To stop Sinkur, run `docker compose -f docker-compose.local.yml down`. To restart, run the launcher. Do not use `down -v` unless you intend to delete all local data. Back up the volume before updating the app.

This is a trusted single-computer deployment, not a remotely accessible or multi-user production service. Do not expose its web or database ports to the internet.
