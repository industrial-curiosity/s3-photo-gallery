import { connectors } from "./connectors.mjs";
const claimShare = "CLAIM_SHARED_MEDIA";
const lost =
    "Shared files are no longer available. Share again or open Phone backup and choose files.";

// Start before connection restoration; unassigned bytes stay in this window only.
export function sharedMedia() {
    const match = /^#share=(.+)$/.exec(location.hash);
    let files,
        destination,
        receipt = 0;
    const panel = document.createElement("section");
    panel.setAttribute("aria-label", "Shared media");
    const status = document.createElement("p");
    status.setAttribute("role", "status");
    const setup = document.getElementById("setup");
    const savedLabel = document.getElementById("saved").closest("label");
    const buttons = document.createElement("div");
    let connect, reset;
    let firstConnection = false;
    function choose(library) {
        destination = library.id;
        firstConnection = false;
        buttons.replaceChildren();
        savedLabel.hidden = true;
        if (connectors().length > 1) offerRetry("Change library");
        status.textContent =
            summary() + "Backing up to " + library.label + " after checks.";
        connect(library.id);
    }
    function offerRetry(label) {
        const retry = document.createElement("button");
        retry.textContent = label;
        retry.onclick = () => {
            destination = undefined;
            buttons.replaceChildren();
            connect("");
            route();
        };
        buttons.replaceChildren(retry);
    }
    function summary() {
        return (
            files.length +
            (files.length === 1 ? " shared file. " : " shared files. ")
        );
    }
    function route() {
        if (!files || !connect || destination || firstConnection) return;
        const libraries = connectors();
        if (!libraries.length) {
            setup.hidden = false;
            firstConnection = true;
            status.textContent =
                summary() + "Connect a library to start backup after checks.";
            return;
        }
        if (libraries.length === 1) return choose(libraries[0]);
        setup.hidden = true;
        status.textContent =
            summary() + "Where should these files be backed up?";
        for (const library of libraries) {
            const button = document.createElement("button");
            button.textContent = library.label;
            button.title = "Back up to " + library.label;
            button.onclick = () => choose(library);
            buttons.append(button);
        }
        buttons.firstElementChild.focus();
    }
    const dismiss = document.createElement("button");
    dismiss.textContent = "Dismiss shared files";
    panel.id = "shared-media";
    panel.append(status, buttons, dismiss);
    panel.hidden = true;
    document.getElementById("setup").before(panel);
    function clear() {
        receipt++;
        files = destination = undefined;
        firstConnection = false;
        buttons.replaceChildren();
        savedLabel.hidden = false;
        panel.hidden = true;
    }
    dismiss.onclick = () => {
        clear();
        if (document.getElementById("gallery").hidden) {
            setup.hidden = false;
            reset?.();
        }
    };
    if (match) {
        history.replaceState(
            history.state,
            "",
            location.pathname + location.search,
        );
        panel.hidden = false;
        status.textContent = "Receiving shared files…";

        const worker = navigator.serviceWorker?.controller;
        if (!worker) status.textContent = lost;
        else {
            const receiving = receipt;
            const channel = new MessageChannel();
            const timer = setTimeout(() => {
                channel.port1.close();
                status.textContent = lost;
            }, 10000);
            channel.port1.onmessage = ({ data }) => {
                clearTimeout(timer);
                channel.port1.close();
                if (receiving !== receipt) return;
                if (
                    !Array.isArray(data?.files) ||
                    !data.files.length ||
                    !data.files.every((file) => file instanceof File)
                ) {
                    status.textContent = lost;
                    return;
                }
                files = data.files;
                route();
            };
            try {
                worker.postMessage({ type: claimShare, token: match[1] }, [
                    channel.port2,
                ]);
            } catch {
                clearTimeout(timer);
                channel.port1.close();
                channel.port2.close();
                status.textContent = lost;
            }
        }
    }
    return {
        start(prepare, resetAction) {
            reset = resetAction;
            connect = prepare;
            route();
        },
        adopt(id, backup) {
            if (!files || (!firstConnection && id !== destination)) return;
            firstConnection = false;
            destination = id;
            if (!navigator.onLine || !backup) {
                status.textContent =
                    "This library needs a connection and phone uploads enabled. Reconnect or choose another destination.";
            } else {
                status.textContent =
                    summary() +
                    "Close Phone backup and retry here if another tab is using it.";
            }
            offerRetry("Retry or change library");
            if (!navigator.onLine || !backup) return;
            const batch = files;
            backup.open(
                batch,
                clear,
                () => files === batch && destination === id,
            );
        },
        clear,
        targets: (id) => Boolean(files && destination && destination === id),
        busy: () => !panel.hidden,
        pending: Boolean(match),
    };
}
