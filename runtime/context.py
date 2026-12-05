class ExecutionContext:
    def __init__(self, source, file_path):
        self.source = source
        self.path = file_path
        self.locations = []

    def push(self, position):
        if not isinstance(position, int):
            raise TypeError("The position value needs to be an integer position value")
        else:
            self.locations.append(position)

    def pop(self):
        if len(self.locations) == 0:
            raise ValueError("The list is current empty")
        self.locations.pop(-1)

    def read(self):
        if len(self.locations) != 0:
            return self.locations[-1]
        else:
            return None