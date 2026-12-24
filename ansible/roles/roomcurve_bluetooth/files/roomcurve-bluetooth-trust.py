#!/usr/bin/python3
"""Trust BlueZ devices paired during RoomCurve Bluetooth pairing mode.

BlueZ keeps Pairing and Trusted as separate properties. Pairing is opt-in
(see roomcurve-bluetooth-pairing): the pairing agent only runs, and the
adapter is only discoverable/pairable, while pairing mode is on. This small
D-Bus client marks newly paired devices as trusted only while pairing mode is
on, so phones can reconnect without relying on agent authorization for every
profile connection; a device paired while pairing mode is on stays trusted
after pairing mode is turned off.
"""
import json
import sys

import dbus
import dbus.mainloop.glib
from gi.repository import GLib

BLUEZ = "org.bluez"
DEVICE_IFACE = "org.bluez.Device1"
PROPS_IFACE = "org.freedesktop.DBus.Properties"
OM_IFACE = "org.freedesktop.DBus.ObjectManager"

# Pairing state (written by roomcurve-bluetooth-pairing, mode 0644).
STATE_FILE = "/run/roomcurve-bluetooth/pairing.json"

bus = None


def pairing_on():
    try:
        with open(STATE_FILE, "r", encoding="utf-8") as fh:
            return bool(json.load(fh).get("on"))
    except (OSError, ValueError):
        return False


def get_props(path):
    try:
        return dbus.Interface(bus.get_object(BLUEZ, path), PROPS_IFACE).GetAll(DEVICE_IFACE)
    except dbus.DBusException:
        return None


def trust_device(path, props=None):
    if props is None:
        props = get_props(path)
    if not props:
        return
    # Devices paired while pairing mode is on are trusted (and stay trusted
    # after pairing mode is turned off). A device that becomes paired while
    # pairing mode is off is left untrusted.
    if not (bool(props.get("Paired", False)) and not bool(props.get("Trusted", False))):
        return
    if not pairing_on():
        return
    try:
        dbus.Interface(bus.get_object(BLUEZ, path), PROPS_IFACE).Set(
            DEVICE_IFACE, "Trusted", dbus.Boolean(True)
        )
        print("trusted %s" % props.get("Address", path), flush=True)
    except dbus.DBusException as exc:
        print("failed to trust %s: %s" % (path, exc), file=sys.stderr, flush=True)


def on_properties_changed(interface, changed, invalidated, path=None):
    if interface == DEVICE_IFACE and path is not None and ("Paired" in changed or "Trusted" in changed):
        trust_device(path)


def on_interfaces_added(path, interfaces):
    if DEVICE_IFACE in interfaces:
        trust_device(path, interfaces[DEVICE_IFACE])


def main():
    global bus
    dbus.mainloop.glib.DBusGMainLoop(set_as_default=True)
    bus = dbus.SystemBus()
    bus.add_signal_receiver(
        on_properties_changed,
        dbus_interface=PROPS_IFACE,
        signal_name="PropertiesChanged",
        bus_name=BLUEZ,
        path_keyword="path",
    )
    bus.add_signal_receiver(
        on_interfaces_added,
        dbus_interface=OM_IFACE,
        signal_name="InterfacesAdded",
        bus_name=BLUEZ,
    )
    # Devices paired earlier are left as they are: trust is only granted for
    # pairings that happen while pairing mode is on.
    GLib.MainLoop().run()


if __name__ == "__main__":
    main()
