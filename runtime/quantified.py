class QuantifiedValue:
    def __init__(self, mode, values):
        if type(mode) is not str:
            raise TypeError("QuantifiedValue requires a valid string as the mode name")
        if type(mode) is str and mode not in ("any", "all"):
            raise ValueError("QuantifiedValue accepts two mode names, \"any\" and \"all\"")
        if type(values) is not list:
            raise TypeError("QuantifiedValue requires the pass in value to be a valid list")
        if len(values) == 0:
            raise ValueError("QuantifiedValue requires at least one value")

        self.mode = mode
        self.values = values

    def __repr__(self):
        return f"QuantifiedValue(mode={self.mode!r}, values={self.values!r})"